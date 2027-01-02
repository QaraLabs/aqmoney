// The tools as an MCP source for Effect's `McpServer`: it publishes the catalog verbatim and maps failures to safe
// one-line errors without leaking account data or defects. What opens an account for a call is the server's
// (apps/server/src/mcp).
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";

import type * as Mcp from "./Mcp.ts";
import { published } from "./tools.ts";

export const serverName = "aqmoney";

export const instructions =
  "Tools for the user's personal finance records. Amounts are decimals with up to four places, currencies ISO codes, dates YYYY-MM-DD. A field left out of a result is null or empty; no nextCursor means the last page. Writes are atomic per call; creating needs a requestId (UUID) so a retry does not duplicate. Before discussing goals, plans or the user's financial situation, read list_financial_context_items; use get_goal_progress for numbers. Nothing here synchronises banks.";

export const protocols = [
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
  McpProtocol.v2025_03_26,
  McpProtocol.v2026_07_28,
] as const;

export const cacheHints = { tools: { ttl: "1 minute", cacheScope: "private" } } as const;

/** A call-level refusal from outside the tool: the account could not be opened. */
export class CallRefused extends Schema.TaggedError<CallRefused>()("CallRefused", {
  message: Schema.String,
}) {}

const decodeTool = Schema.decodeUnknownEffect(McpSchema.Tool);
const internalError = new McpSchema.InternalError({ message: "Internal error" });

/** Runs one tool for whoever asked. */
export type CallTool<R> = (
  name: string,
  args: unknown,
  compact: boolean,
) => Effect.Effect<Mcp.Result, Mcp.UnknownTool | CallRefused, R>;

/** The tools of the catalog, each call run by `callTool`. */
export const layerTools = <R>(callTool: CallTool<R>) =>
  Layer.unwrap(
    Effect.gen(function* () {
      // The catalog is part of the source: one that does not decode is a defect.
      const tools = yield* Effect.orDie(Effect.forEach(published, (tool) => decodeTool(tool)));
      return McpServer.toolSource({
        list: Effect.succeed(tools),
        call: (name, args) =>
          Effect.gen(function* () {
            const { protocolVersion } = yield* McpSchema.McpRequestContext;
            const compact = protocolVersion === McpProtocol.v2026_07_28.protocolVersion;
            const { text, isError } = yield* callTool(name, args, compact);
            return new McpSchema.CallToolResult({ content: [{ type: "text", text }], isError });
          }).pipe(
            Effect.catchTag("CallRefused", (error) =>
              Effect.succeed(
                new McpSchema.CallToolResult({
                  content: [{ type: "text", text: error.message }],
                  isError: true,
                }),
              ),
            ),
            Effect.catchTag("UnknownTool", () => Effect.fail(new Cause.NoSuchElementError())),
            // Never pass internal causes or account data to the log or back to the client.
            Effect.catchCause(
              (cause): Effect.Effect<never, McpSchema.InternalError | Cause.NoSuchElementError> => {
                const failure = Cause.squash(cause);
                return Cause.isNoSuchElementError(failure)
                  ? Effect.fail(failure)
                  : Effect.fail(internalError);
              },
            ),
          ),
      });
    }),
  );
