import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/**
 * Picks a category for a new transaction that has a payee but neither a tag nor a merchant, as
 * ZenMoney does (probes 183, 195, 196). It runs inside the push, so it sees the request's own
 * writes.
 */
export class TagSuggester extends Context.Service<
  TagSuggester,
  {
    /** The id of one of the user's tags, or undefined for no suggestion. */
    readonly suggest: (
      space: number,
      transaction: {
        readonly payee: string;
        readonly originalPayee: string;
        readonly mcc: number | null;
      },
    ) => Effect.Effect<string | undefined>;
  }
>()("aqmoney/server/sync/TagSuggester") {}

/**
 * Suggests nothing. ZenMoney's model is not public and ours belongs to `/v8/suggest/`, which this
 * server does not have yet; until then a new transaction keeps the tags it was sent with.
 */
export const layerNone = Layer.succeed(
  TagSuggester,
  TagSuggester.of({ suggest: () => Effect.succeed(undefined) }),
);
