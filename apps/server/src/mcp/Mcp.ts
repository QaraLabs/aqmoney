import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Money from "../money/Money.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import * as Documents from "../sync/Documents.ts";
import * as Ledger from "./Ledger.ts";
import { published, type Published, runs } from "./tools.ts";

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

/** ZenMoney's MCP tools over a user's data (docs/protocol/mcp-implementation.md). */
export class Mcp extends Context.Service<
  Mcp,
  {
    /** The tools, in the order clients list them. */
    readonly tools: ReadonlyArray<Published>;
    /**
     * Runs one tool for the user who owns `space`. A call is atomic: one that is refused, or
     * fails, wrote nothing.
     */
    readonly call: (
      space: number,
      name: string,
      args: unknown,
    ) => Effect.Effect<Result, UnknownTool | DatabaseError>;
  }
>()("aqmoney/server/mcp/Mcp") {}

const refused = (text: string): Result => ({ text, isError: true });

/** JSON with every bigint, an amount, as the exact decimal number. */
const stringify = (value: unknown): string =>
  JSON.stringify(value, (_key, member: unknown) =>
    typeof member === "bigint" ? JSON.rawJSON(Money.format(member)) : member,
  );

const make = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const ledger = yield* Ledger.Ledger;

  return Mcp.of({
    tools: published,
    call: Effect.fn("Mcp.call")(function* (space: number, name: string, args: unknown) {
      const run = runs[name];
      if (run === undefined) return yield* new UnknownTool({ name });
      return yield* documents
        .transaction(Effect.flatMap(ledger.open(space), (call) => run(call, args)))
        .pipe(
          Effect.map((result): Result => ({ text: stringify(result), isError: false })),
          // The messages are for the caller, who sent what they quote; they are never logged.
          Effect.catchTags({
            ToolError: (error) => Effect.succeed(refused(error.message)),
            // The sync engine's refusals, in ZenMoney's words.
            ValidationError: (error) => Effect.succeed(refused(`rejected: ${error.message}`)),
            ServerError: (error) => Effect.succeed(refused(`rejected: ${error.message}`)),
            Conflict: (error) => Effect.succeed(refused(error.message)),
          }),
        );
    }),
  });
});

export const layer = Layer.effect(Mcp, make).pipe(Layer.provide(Ledger.layer));
