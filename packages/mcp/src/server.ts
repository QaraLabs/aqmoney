// The MCP server wiring over Effect's `McpServer`: publishes the catalog verbatim, serializes
// tool calls one at a time, refreshes from other devices before each call, and maps failures to
// safe one-line errors without leaking account data or defects.
import type * as Access from "@aqmoney/engine/sync/access.ts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpSchema from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";

import * as Mcp from "./Mcp.ts";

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

/** A call-level refusal from outside the tool (for example, refreshing while offline). */
export class CallRefused extends Schema.TaggedError<CallRefused>()("CallRefused", {
  message: Schema.String,
}) {}

const decodeTool = Schema.decodeUnknownEffect(McpSchema.Tool);
const internalError = new McpSchema.InternalError({ message: "Internal error" });

export interface ToolSourceOptions {
  readonly caller: () => Access.Caller;
  /** Runs before every tool call, inside the call-serialization semaphore (e.g. `account.refresh`). */
  readonly beforeCall?: Effect.Effect<void, CallRefused>;
  /**
   * Runs after a successful tool call, inside the call-serialization semaphore (e.g.
   * `account.compact`). Errors are swallowed so a committed write never fails on maintenance.
   */
  readonly afterCall?: Effect.Effect<void, unknown>;
  /** Wraps the tool execution (e.g. applying the account's server-aligned clock). */
  readonly wrapCall?: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

export const layerTools = ({ afterCall, beforeCall, caller, wrapCall }: ToolSourceOptions) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const mcp = yield* Mcp.Mcp;
      // The catalog is part of the source: one that does not decode is a defect.
      const tools = yield* Effect.orDie(Effect.forEach(mcp.tools, (tool) => decodeTool(tool)));
      const turn = Semaphore.makeUnsafe(1);
      const wrap = wrapCall ?? (<A, E, R>(effect: Effect.Effect<A, E, R>) => effect);
      return McpServer.toolSource({
        list: Effect.succeed(tools),
        call: (name, args) =>
          turn
            .withPermit(
              Effect.gen(function* () {
                const { protocolVersion } = yield* McpSchema.McpRequestContext;
                const compact = protocolVersion === McpProtocol.v2026_07_28.protocolVersion;
                if (beforeCall !== undefined) {
                  yield* beforeCall;
                }
                const { text, isError } = yield* wrap(mcp.call(caller(), name, args, compact));
                if (!isError && afterCall !== undefined) {
                  yield* Effect.ignore(afterCall);
                }
                return new McpSchema.CallToolResult({
                  content: [{ type: "text", text }],
                  isError,
                });
              }),
            )
            .pipe(
              Effect.catchTag("CallRefused", (error) =>
                Effect.succeed(
                  new McpSchema.CallToolResult({
                    content: [{ type: "text", text: error.message }],
                    isError: true,
                  }),
                ),
              ),
              Effect.catchTag("UnknownTool", () => Effect.fail(new Cause.NoSuchElementError())),
              // Never pass internal causes or account data to stderr or back to the client.
              Effect.catchCause(
                (
                  cause,
                ): Effect.Effect<never, McpSchema.InternalError | Cause.NoSuchElementError> => {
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

export const layerStdio = (options: ToolSourceOptions & { readonly version: string }) =>
  McpServer.layerStdio({
    name: serverName,
    version: options.version,
    instructions,
    protocols,
    cacheHints,
    registrations: layerTools(options),
  });
