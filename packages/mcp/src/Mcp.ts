import * as Money from "@aqmoney/engine/money/Money.ts";
import type { Caller } from "@aqmoney/engine/sync/access.ts";
import * as Documents from "@aqmoney/engine/sync/Documents.ts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { describeKeepError } from "./errors.ts";
import * as Ledger from "./Ledger.ts";
import { published, runs } from "./tools.ts";
import type { Published } from "./tools.ts";

/** No tool has this name. */
export class UnknownTool extends Schema.TaggedError<UnknownTool>()("UnknownTool", {
  name: Schema.String,
}) {
  override get message(): string {
    return "No tool has this name";
  }
}

/** What a tool call answers. */
export interface Result {
  /**
   * The result as JSON text, amounts written exactly; for a refused call, the reason, worded
   * for the model that called.
   */
  readonly text: string;
  readonly isError: boolean;
}

/** The MCP tools over an open account's documents. */
export class Mcp extends Context.Service<
  Mcp,
  {
    /** The tools, in the order clients list them. */
    readonly tools: ReadonlyArray<Published>;
    /**
     * Runs one tool for a user of a space, who sees and changes what shared access lets them
     * (sync/access.ts). A call is atomic: one that is refused, or fails, wrote nothing.
     */
    readonly call: (
      caller: Caller,
      name: string,
      args: unknown,
      compact?: boolean,
    ) => Effect.Effect<Result, UnknownTool>;
  }
>()("aqmoney/mcp/Mcp") {}

const refused = (text: string): Result => ({ text, isError: true });

/**
 * JSON with every bigint, an amount, as the exact decimal number. What says nothing is left
 * out, for it is most of a row: null, no extra tags, no receipt.
 */
const stringify = (value: unknown): string =>
  JSON.stringify(value, (key, member: unknown) => {
    if (typeof member === "bigint") {
      return JSON.rawJSON(Money.format(member));
    }
    if (member === null || (key === "hasReceipt" && member === false)) {
      return undefined;
    }
    return key === "tagIds" && Array.isArray(member) && member.length === 0 ? undefined : member;
  });

const make = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const ledger = yield* Ledger.Ledger;

  return Mcp.of({
    tools: published,
    call: Effect.fn("Mcp.call")(function* (
      caller: Caller,
      name: string,
      args: unknown,
      compact = false,
    ) {
      const run = runs.get(name);
      if (run === undefined) {
        return yield* new UnknownTool({ name });
      }
      return yield* documents
        .transaction(Effect.flatMap(ledger.open(caller), (call) => run(call, args, compact)))
        .pipe(
          Effect.map((result): Result => ({ text: stringify(result), isError: false })),
          // The messages are for the caller, who sent what they quote; they are never logged.
          Effect.catchTags({
            ToolError: (error) => Effect.succeed(refused(error.message)),
            // The sync engine's refusals, in ZenMoney's words.
            ValidationError: (error) => Effect.succeed(refused(`rejected: ${error.message}`)),
            ServerError: (error) => Effect.succeed(refused(`rejected: ${error.message}`)),
            Conflict: (error) => Effect.succeed(refused(error.message)),
            KeepFailed: (error) => Effect.succeed(refused(describeKeepError(error.cause))),
          }),
        );
    }),
  });
});

export const layer = Layer.effect(Mcp, make).pipe(Layer.provide(Ledger.layer));
