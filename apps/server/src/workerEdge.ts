// Stateless edge handling for the Cloudflare Worker (`worker.ts`). Answers CORS preflights,
// discovery documents, OpenAPI, unknown-path 404s, wrong methods, and missing-Authorization 401s
// directly in the outer Worker so none of them spend a Durable Object request or wake the DO.
import * as OpenApi from "effect/http-api/OpenApi";

import { consentPage, loginPage, oauthScope, signUpPage } from "./auth/options.ts";
import { Api } from "./docs/Api.ts";
import * as ZenMoney from "./http/zenmoney.ts";
import { resourceMetadataUrl } from "./mcp/http.ts";
import * as OAuth from "./oauth/OAuth.ts";

export interface EdgeConfig {
  readonly publicUrl: string;
  readonly webOrigins: ReadonlyArray<string>;
}

const encoder = new TextEncoder();

const nginxNotFoundBody =
  '<html>\n<head><title>404 Not Found</title></head>\n<body bgcolor="white">\n<center><h1>404 Not Found</h1></center>\n<hr><center>nginx</center>\n</body>\n</html>\n';
const nginxNotFoundBytes = encoder.encode(nginxNotFoundBody);
const nginxNotFoundEtag = ZenMoney.weakEtag(nginxNotFoundBytes);

const notFound = () =>
  new Response(nginxNotFoundBody, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": String(nginxNotFoundBytes.length),
      ETag: nginxNotFoundEtag,
    },
  });

const jsonResponse = (
  status: number,
  text: string,
  headers?: Record<string, string>,
  method = "GET",
) => {
  const bytes = encoder.encode(text);
  return new Response(method === "HEAD" ? null : bytes, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(bytes.length),
      ETag: ZenMoney.weakEtag(bytes),
      ...headers,
    },
  });
};

const zenmoneyPreflight = (request: Request, methods = "POST") => {
  const asked = request.headers.get("access-control-request-headers") || undefined;
  const headers = new Headers({
    ...ZenMoney.allowOrigin,
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Max-Age": String(ZenMoney.preflightMaxAge),
    "Content-Length": "0",
  });
  if (asked !== undefined) {
    headers.set("Vary", "Access-Control-Request-Headers");
    headers.set("Access-Control-Allow-Headers", asked);
  }
  return new Response(null, { status: 204, headers });
};

const appCorsHeaders = (request: Request, webOrigins: ReadonlyArray<string>) => {
  const origin = request.headers.get("origin");
  if (webOrigins.length === 1 && webOrigins[0] !== undefined) {
    return { "Access-Control-Allow-Origin": webOrigins[0], Vary: "Origin" };
  }
  if (origin !== null && webOrigins.includes(origin)) {
    return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  }
  return { Vary: "Origin" };
};

const appPreflight = (request: Request, webOrigins: ReadonlyArray<string>) =>
  new Response(null, {
    status: 204,
    headers: {
      ...appCorsHeaders(request, webOrigins),
      "Access-Control-Allow-Methods": "GET, HEAD, PUT, PATCH, POST, DELETE",
      "Access-Control-Allow-Headers": "authorization, content-type, if-none-match",
      "Access-Control-Expose-Headers": "etag",
      "Access-Control-Max-Age": String(ZenMoney.preflightMaxAge),
      "Content-Length": "0",
    },
  });

let cachedOpenApi: string | undefined;
const openApiJson = () => (cachedOpenApi ??= JSON.stringify(OpenApi.fromApi(Api)));

/** Allowed methods for each of our own authenticated `/v1/*` routes. */
const v1AllowedMethods = (pathname: string): ReadonlySet<string> | undefined => {
  switch (pathname) {
    case "/v1/accounts":
    case "/v1/logins":
    case "/v1/receipts":
      return new Set(["POST"]);
    case "/v1/account":
      return new Set(["GET", "PUT", "DELETE"]);
    case "/v1/vault":
    case "/v1/passkeys":
      return new Set(["GET", "POST"]);
    case "/v1/passkey":
      return new Set(["GET"]);
    case "/v1/dictionary":
      return new Set(["GET"]);
    case "/v1/move":
      return new Set(["POST", "DELETE"]);
    case "/v1/setup":
      return new Set(["GET", "PUT", "DELETE"]);
    case "/v1/preferences":
      return new Set(["GET", "PUT"]);
    case "/v1/export":
      return new Set(["GET"]);
    case "/v1/import/backup":
    case "/v1/import/zenmoney":
    case "/v1/sync/zenmoney":
      return new Set(["POST"]);
    case "/v1/members":
      return new Set(["GET", "POST"]);
    default:
      if (/^\/v1\/records\/[^/]+$/.test(pathname)) {
        return new Set(["GET", "PUT", "DELETE"]);
      }
      if (/^\/v1\/passkeys\/[^/]+$/.test(pathname)) {
        return new Set(["DELETE"]);
      }
      if (/^\/v1\/rates\/[^/]+$/.test(pathname)) {
        return new Set(["GET"]);
      }
      if (/^\/v1\/members\/[^/]+$/.test(pathname)) {
        return new Set(["DELETE"]);
      }
      if (/^\/v1\/members\/[^/]+\/password$/.test(pathname)) {
        return new Set(["POST"]);
      }
      return undefined;
  }
};

/** Routes of ours that take no bearer token: public data, and those whose body says who asks. */
const openToAll = (pathname: string): boolean =>
  ["/v1/accounts", "/v1/dictionary", "/v1/move"].includes(pathname) ||
  pathname.startsWith("/v1/rates/");

/**
 * Answers stateless requests at the Worker edge without touching the Durable Object.
 * Returns `undefined` when the request must be forwarded to the Durable Object.
 */
export function handleEdge(request: Request, config: EdgeConfig): Response | undefined {
  const { pathname } = new URL(request.url);
  const { method } = request;

  // Docs & discovery
  if (pathname === "/") {
    if (method === "GET" || method === "HEAD") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/docs", "Cache-Control": "public, max-age=3600" },
      });
    }
    return notFound();
  }
  if (pathname === "/openapi.json") {
    if (method === "GET" || method === "HEAD") {
      return new Response(method === "HEAD" ? null : openApiJson(), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }
    return notFound();
  }
  if (pathname === "/docs") {
    return method === "GET" || method === "HEAD" ? undefined : notFound();
  }
  if (pathname === "/.well-known/oauth-authorization-server") {
    if (method !== "GET" && method !== "HEAD") {
      return notFound();
    }
    return jsonResponse(
      200,
      JSON.stringify(OAuth.authorizationServerMetadata(config.publicUrl)),
      { ...ZenMoney.allowOrigin, "Cache-Control": "public, max-age=300" },
      method,
    );
  }
  if (pathname === "/.well-known/oauth-protected-resource/mcp") {
    if (method !== "GET" && method !== "HEAD") {
      return notFound();
    }
    return jsonResponse(
      200,
      JSON.stringify(OAuth.protectedResourceMetadata(config.publicUrl)),
      { ...ZenMoney.allowOrigin, "Cache-Control": "public, max-age=300" },
      method,
    );
  }

  // Health check (GET reaches the DO to verify SQLite answers; OPTIONS handled at edge)
  if (pathname === "/health") {
    if (method === "OPTIONS") {
      return appPreflight(request, config.webOrigins);
    }
    return method === "GET" ? undefined : notFound();
  }

  // Our own `/v1/*` routes: CORS preflight, method check, and missing-auth 401 without DO wakeup
  const v1Methods = v1AllowedMethods(pathname);
  if (v1Methods !== undefined) {
    if (method === "OPTIONS") {
      return appPreflight(request, config.webOrigins);
    }
    const cors = appCorsHeaders(request, config.webOrigins);
    if (!v1Methods.has(method)) {
      return Response.json({ error: "method_not_allowed" }, { status: 405, headers: cors });
    }
    if (!openToAll(pathname) && !request.headers.get("authorization")) {
      return Response.json({ error: "unauthorized" }, { status: 401, headers: cors });
    }
    return undefined;
  }

  // ZenMoney-compatible routes
  if (
    pathname === "/v8/diff" ||
    pathname === "/v8/diff/" ||
    pathname === "/oauth2/token" ||
    pathname === "/oauth2/token/" ||
    pathname === "/oauth2/revoke" ||
    pathname === "/oauth2/revoke/"
  ) {
    if (method === "OPTIONS") {
      return zenmoneyPreflight(request, "POST");
    }
    return method === "POST" ? undefined : notFound();
  }
  if (pathname === "/v8/suggest" || pathname === "/v8/suggest/") {
    if (method === "OPTIONS") {
      return zenmoneyPreflight(request, "GET,POST");
    }
    if (method !== "GET" && method !== "POST") {
      return jsonResponse(404, '{"error":{"message":"File not found","code":"fileNotFound"}}');
    }
    return undefined;
  }
  if (pathname === "/parse_qr_code" || pathname === "/parse_qr_code/") {
    if (method === "OPTIONS" && request.headers.get("origin") !== null) {
      return zenmoneyPreflight(request, "POST");
    }
    return method === "POST" ? undefined : notFound();
  }
  if (pathname === "/oauth2/authorize" || pathname === "/oauth2/authorize/") {
    return method === "GET" ? undefined : notFound();
  }
  if (pathname === loginPage || pathname === signUpPage || pathname === consentPage) {
    return method === "GET" || method === "POST" ? undefined : notFound();
  }

  // MCP endpoint: reject missing Authorization without waking the DO (OAuth discovery trigger)
  if (pathname === "/mcp") {
    if (method !== "OPTIONS" && !request.headers.get("authorization")) {
      return new Response(null, {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl(config.publicUrl)}", scope="${oauthScope}"`,
          "Content-Length": "0",
        },
      });
    }
    return undefined;
  }

  // Any other path (bots, scanners, typos) gets ZenMoney's 404 without waking the DO.
  return notFound();
}
