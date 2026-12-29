// `/mcp`: the tools over MCP's streamable HTTP, on Effect's own MCP server. It speaks JSON-RPC,
// negotiates the protocol version and keeps the sessions; the tools come from the `Mcp` service
// as a tool source, so they publish the catalog's input schemas as they are and answer a refused
// call as a tool result the model can read.
import * as ByteSize from "effect/ByteSize";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import { oauthScope } from "../auth/options.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import type * as Access from "../sync/access.ts";
import * as Mcp from "./Mcp.ts";

/** The user a request's token belongs to. */
export class CurrentUser extends Context.Service<CurrentUser, Access.Caller>()(
  "aqmoney/server/mcp/CurrentUser",
) {}

/**
 * Where a client finds how to get a token for `/mcp` (RFC 9728). The document itself belongs to
 * the OAuth routes; this is the one place its address is spelled.
 */
export const resourceMetadataUrl = (publicUrl: string): string =>
  `${publicUrl}/.well-known/oauth-protected-resource/mcp`;

/** ZenMoney's 401 (probes 229, 230): no body and no content type. */
const unauthorized = (publicUrl: string, invalidToken: boolean) =>
  HttpServerResponse.empty({
    status: 401,
    headers: {
      "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl(publicUrl)}", scope="${oauthScope}"${invalidToken ? ', error="invalid_token"' : ""}`,
      "Content-Length": "0",
    },
  });

const instructions =
  "Tools for the user's personal finance records. Amounts are decimals with up to four places, currencies ISO codes, dates YYYY-MM-DD. A field left out of a result is null or empty; no nextCursor means the last page. Writes are atomic per call; creating needs a requestId (UUID) so a retry does not duplicate. Before discussing goals, plans or the user's financial situation, read list_financial_context_items; use get_goal_progress for numbers. Nothing here synchronises banks.";

/** A request carries one message or a small batch of them, never a file. */
const maxBody = ByteSize.mebibytes(4);

/**
 * Every request needs the bearer token `/v8/diff/` takes. ZenMoney's own `/mcp` refused its diff
 * token (probe 230) for a reason that is not known; any live token is accepted here.
 */
const layerAuthentication = HttpRouter.middleware<{ provides: CurrentUser }>()(
  Effect.gen(function* () {
    const authentication = yield* Authentication.Authentication;
    const { publicUrl } = yield* ServerConfig.ServerConfig;
    return (handler) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const user = yield* Effect.result(authentication.authenticate(request.headers));
        if (Result.isSuccess(user)) {
          return yield* handler.pipe(
            Effect.provideService(CurrentUser, user.success),
            Effect.provideService(HttpIncomingMessage.MaxBodySize, maxBody),
          );
        }
        const failure = user.failure;
        switch (failure._tag) {
          case "Unauthorized":
            return unauthorized(publicUrl, failure.invalidToken);
          case "TooManyRequests":
            return ZenMoney.tooManyRequests();
          default:
            // The log names the failure, never its content.
            yield* Effect.logError("MCP authentication failed", { failure: failure._tag });
            return HttpServerResponse.empty({ status: 500 });
        }
      });
  }),
).layer;

const decodeTool = Schema.decodeUnknownEffect(McpSchema.Tool);

const internalError = new McpSchema.InternalError({ message: "Internal error" });

const layerTools = Layer.unwrap(
  Effect.gen(function* () {
    const mcp = yield* Mcp.Mcp;
    // The catalog is part of the source: one that does not decode is a defect.
    const tools = yield* Effect.orDie(Effect.forEach(mcp.tools, (tool) => decodeTool(tool)));
    return McpServer.toolSource({
      list: Effect.succeed(tools),
      call: (name, args) =>
        Effect.gen(function* () {
          const user = yield* CurrentUser;
          const { protocolVersion } = yield* McpSchema.McpRequestContext;
          const compact = protocolVersion === McpProtocol.v2026_07_28.protocolVersion;
          const { text, isError } = yield* mcp.call(user, name, args, compact);
          return new McpSchema.CallToolResult({
            content: [{ type: "text", text }],
            isError,
          });
        }).pipe(
          Effect.catchTag("UnknownTool", () => Effect.fail(new Cause.NoSuchElementError())),
          // Effect's server logs whatever else fails, and a failure of ours can hold a statement
          // or a document. So it is logged here by name, and the server is given nothing.
          Effect.catchCause(
            (cause): Effect.Effect<never, McpSchema.InternalError | Cause.NoSuchElementError> => {
              const failure = Cause.squash(cause);
              if (Cause.isNoSuchElementError(failure)) {
                return Effect.fail(failure);
              }
              return Effect.andThen(
                Effect.logError("MCP tool failed", {
                  tool: name,
                  failure: failure instanceof Error ? failure.name : "defect",
                }),
                Effect.fail(internalError),
              );
            },
          ),
        ),
    });
  }),
);

/**
 * `POST /mcp`. Sessions are kept in memory: a client of a restarted server initialises again.
 * A browser may call only from the server's own origin, which guards against DNS rebinding.
 */
export const layerRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { publicUrl } = yield* ServerConfig.ServerConfig;
    return McpServer.layerHttp({
      name: "aqmoney",
      version: "0.1.0",
      instructions,
      path: "/mcp",
      protocols: [
        McpProtocol.v2025_11_25,
        McpProtocol.v2025_06_18,
        McpProtocol.v2025_03_26,
        McpProtocol.v2026_07_28,
      ],
      cacheHints: { tools: { ttl: "1 minute", cacheScope: "private" } },
      allowSubscriptions: false,
      allowedOrigins: [publicUrl],
      registrations: layerTools,
    });
  }),
).pipe(Layer.provide(layerAuthentication));
