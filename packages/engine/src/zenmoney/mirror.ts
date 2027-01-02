// What the import and the two-way sync share: which entities are copied, how currencies are
// matched, and how a copy is written here.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import * as Documents from "../sync/Documents.ts";
import type * as Sync from "../sync/Sync.ts";
import type { Diff } from "./ZenMoneyClient.ts";

/** The entities kept in step with ZenMoney, in the engine's write order. */
export const synced = [
  "account",
  "tag",
  "merchant",
  "reminder",
  "reminderMarker",
  "transaction",
] as const;
export type SyncedKind = (typeof synced)[number];

/** The entities an import copies: budgets too, once. The dictionaries stay ours. */
export const copied = [...synced, "budget"] as const;

/** The sync engine refused an object of ZenMoney's. */
export class InvalidZenMoneyData extends Schema.TaggedError<InvalidZenMoneyData>()(
  "InvalidZenMoneyData",
  {
    /** The engine's words: they name the object and the property, never an amount. */
    detail: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    return "ZenMoney's data was refused by the sync engine";
  }
}

/** The failures of a `Sync.push` of ZenMoney's objects, as ours. */
export const refused = (push: ReturnType<Sync.Sync["Service"]["push"]>) =>
  push.pipe(
    Effect.catchTags({
      ValidationError: ({ message }) => Effect.fail(new InvalidZenMoneyData({ detail: message })),
      ServerError: () => Effect.fail(new InvalidZenMoneyData({})),
      // The push runs in the transaction that read the stored times, so nothing is newer.
      Conflict: (conflict) => Effect.die(conflict),
    }),
  );

/** Server time in unix seconds. */
export const seconds = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));

/** The key of an object within a user's data. */
export const key = (kind: string, id: string): string => `${kind}\0${id}`;

/** ZenMoney's currency codes by its instrument ids. Its ids are not ours: currencies are matched by code. */
export const instrumentCodes = (diff: Diff): ReadonlyMap<number, string> =>
  new Map(
    (diff.instrument ?? []).flatMap((instrument) => {
      const id = Json.integer(instrument["id"]);
      const code = instrument["shortTitle"];
      return id === undefined || typeof code !== "string" ? [] : [[id, code]];
    }),
  );

export const instrumentIds = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const ids = new Map<string, number>();
  for (const { row } of yield* documents.ofKinds(Documents.shared, ["instrument"])) {
    const { id, shortTitle } = row;
    if (typeof id === "number" && typeof shortTitle === "string") {
      ids.set(shortTitle, id);
    }
  }
  return ids;
});

const isInstrument = (name: string): boolean =>
  name === "instrument" || name.endsWith("Instrument");

/**
 * A copy of the object with its instrument ids replaced by `to`'s. An id `to` has nothing for is
 * left as it is and listed in `missing`.
 */
export const mapInstruments = (
  object: Json.Members,
  to: (id: number) => number | undefined,
  isKey: (name: string) => boolean = isInstrument,
) => {
  const missing: Array<number> = [];
  const mapped = Object.entries(object).map(([name, value]): [string, unknown] => {
    const id = isKey(name) ? Json.integer(value) : undefined;
    if (id === undefined) {
      return [name, value];
    }
    const target = to(id);
    if (target === undefined) {
      missing.push(id);
    }
    return [name, target === undefined ? value : new Json.Num(String(target))];
  });
  return { object: Object.fromEntries(mapped), missing };
};
