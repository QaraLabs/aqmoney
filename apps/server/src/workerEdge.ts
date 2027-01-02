// What the Worker answers on its own: a browser's preflights, the documentation, and refusals. The Durable Object is paid
// for by the time it is awake, so what does not need its database does not wake it.
import * as HttpApi from "effect/http-api/HttpApi";
import * as OpenApi from "effect/http-api/OpenApi";

import { Api } from "./docs/Api.ts";
import { cors, oldSignIn, tooOld } from "./http.ts";

export interface EdgeConfig {
  readonly webOrigins: ReadonlyArray<string>;
}

/** The routes of the contract: the methods of each path, and whether they take a token. */
const routes = new Map<
  string,
  { readonly path: RegExp; readonly methods: Map<string, { readonly token: boolean }> }
>();
HttpApi.reflect(Api, {
  onGroup: () => {},
  onEndpoint: ({ endpoint: { method, path }, middleware }) => {
    const route = routes.get(path) ?? {
      path: new RegExp(`^${path.replaceAll(/:\w+/g, "[^/]+")}$`),
      methods: new Map(),
    };
    route.methods.set(method, { token: middleware.size > 0 });
    routes.set(path, route);
  },
});

const notFound = () => new Response(null, { status: 404 });
const cached = { "Cache-Control": "public, max-age=3600" };

let openApi: string | undefined;

/** The answer to a request that needs no database; undefined for one that the Durable Object has to answer. */
export function handleEdge(request: Request, { webOrigins }: EdgeConfig): Response | undefined {
  const { pathname } = new URL(request.url);
  const { method } = request;

  if (method === "GET" || method === "HEAD") {
    switch (pathname) {
      case "/":
        return new Response(null, { status: 302, headers: { Location: "/docs", ...cached } });
      case "/docs":
        return undefined;
      case "/openapi.json":
        openApi ??= JSON.stringify(OpenApi.fromApi(Api));
        return new Response(method === "HEAD" ? null : openApi, {
          headers: { "Content-Type": "application/json; charset=utf-8", ...cached },
        });
      case oldSignIn:
      case `${oldSignIn}/`:
        return new Response(method === "HEAD" ? null : tooOld, {
          status: 410,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
    }
  }

  const route = [...routes.values()].find(({ path }) => path.test(pathname));
  if (route === undefined) {
    return notFound();
  }
  const origin = request.headers.get("origin") ?? "";
  const headers = {
    Vary: "Origin",
    ...(webOrigins.includes(origin) && { "Access-Control-Allow-Origin": origin }),
  };
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Methods": cors.allowedMethods.join(", "),
        "Access-Control-Allow-Headers": cors.allowedHeaders.join(", "),
        "Access-Control-Max-Age": String(cors.maxAge),
      },
    });
  }
  const operation = route.methods.get(method);
  if (operation === undefined) {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers });
  }
  return operation.token && !request.headers.has("authorization")
    ? Response.json({ error: "unauthorized" }, { status: 401, headers })
    : undefined;
}
