import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import * as Links from "./Links.ts";
import {
  copied,
  instrumentCodes,
  key,
  mapInstruments,
  refused,
  seconds,
  synced,
} from "./mirror.ts";
import type { InvalidZenMoneyData } from "./mirror.ts";
import * as ZenMoneyClient from "./ZenMoneyClient.ts";

/** The account already holds more than a new one starts with, or was imported before. */
export class AccountNotEmpty extends Schema.TaggedError<AccountNotEmpty>()("AccountNotEmpty", {}) {
  override get message(): string {
    return "The account is not empty";
  }
}

/** ZenMoney's data uses currencies that have no instrument here. */
export class UnknownInstrument extends Schema.TaggedError<UnknownInstrument>()(
  "UnknownInstrument",
  {
    /** The currency codes, or "#<ZenMoney's id>" for an id ZenMoney's own list does not have. */
    codes: Schema.Array(Schema.String),
  },
) {
  override get message(): string {
    return "ZenMoney's data uses currencies that have no instrument here";
  }
}

/** How many objects of each entity were copied. */
export type Imported = { readonly [kind: string]: number };

/**
 * Copies a ZenMoney account into a new account here. None of it is ZenMoney's behaviour: the
 * choices are listed in docs/protocol/unknowns.md.
 */
export class Importer extends Context.Service<
  Importer,
  {
    /**
     * Reads the whole ZenMoney account behind `token` with one full diff and writes it into
     * `space` through the sync engine, so every object passes the rules of a client's push. The
     * account must hold nothing but its starter data, which ZenMoney's replaces. The token is
     * used for that one request.
     */
    readonly importAccount: (
      space: number,
      token: Redacted.Redacted<string>,
    ) => Effect.Effect<
      Imported,
      | AccountNotEmpty
      | UnknownInstrument
      | InvalidZenMoneyData
      | ZenMoneyClient.TokenRejected
      | ZenMoneyClient.ZenMoneyRejected
      | ZenMoneyClient.ZenMoneyUnavailable
      | DatabaseError
    >;
    /**
     * Writes a whole account that was read from a file, `user` being its owner's settings, as
     * `importAccount` does a ZenMoney one: into an account that holds only its starter data,
     * through the sync engine, atomically. Nothing links the account to ZenMoney.
     */
    readonly importDiff: (
      space: number,
      diff: ZenMoneyClient.Diff,
      user: Json.Members,
    ) => Effect.Effect<
      Imported,
      AccountNotEmpty | UnknownInstrument | InvalidZenMoneyData | DatabaseError
    >;
  }
>()("aqmoney/server/zenmoney/Importer") {}

/** The user the account belongs to: a diff can carry the other members of a family too. */
export const owner = (diff: ZenMoneyClient.Diff): Json.Members | undefined => {
  const id = Json.integer(diff.account?.[0]?.["user"]);
  const users = diff.user ?? [];
  return users.find((user) => id !== undefined && Json.integer(user["id"]) === id) ?? users[0];
};

const make = Effect.gen(function* () {
  const client = yield* ZenMoneyClient.ZenMoneyClient;
  const dictionary = yield* Dictionary.Dictionary;
  const documents = yield* Documents.Documents;
  const links = yield* Links.Links;
  const sync = yield* Sync.Sync;

  /** Whether the account holds only what a new one starts with: its debt account and categories. */
  const empty = Effect.fnUntraced(function* (space: number) {
    return (
      (yield* links.link(space)) === undefined &&
      (yield* documents.count(space, ["account"])) <= 1 &&
      (yield* documents.count(space, [
        "merchant",
        "reminder",
        "reminderMarker",
        "transaction",
        "budget",
      ])) === 0
    );
  });

  /**
   * Writes `diff` into `space`: the one copy both an import and a restore make. An import passes
   * the ZenMoney user its account is linked to; a file has none.
   */
  const write = Effect.fnUntraced(function* (
    space: number,
    diff: ZenMoneyClient.Diff,
    user: Json.Members,
    zenmoneyUser: number | undefined,
  ) {
    // ZenMoney sends its whole dictionary, so only an instrument an object uses can refuse
    // the import.
    const codes = instrumentCodes(diff);
    const ours = yield* dictionary.instrumentIds;
    const unknown = new Set<string>();
    const withOurInstruments = (object: Json.Members, isKey?: (name: string) => boolean) => {
      const mapped = mapInstruments(object, (id) => ours.get(codes.get(id) ?? ""), isKey);
      for (const id of mapped.missing) {
        unknown.add(codes.get(id) || `#${id}`);
      }
      return mapped.object;
    };
    const rows = copied.map(
      (kind) =>
        [
          kind,
          (diff[kind] ?? [])
            // A full sync carries no tombstones, and the soft-deleted are left behind.
            .filter((object) => object["deleted"] !== true)
            .map((object) => withOurInstruments(object)),
        ] as const,
    );
    // `currency` is the user's main currency. `country` is ZenMoney's id of a country, and
    // the countries here have ids of their own; `countryCode` says the same.
    const settings = Object.fromEntries(
      Object.entries(withOurInstruments(user, (name) => name === "currency")).filter(
        ([name]) => name !== "country",
      ),
    );
    if (unknown.size > 0) {
      return yield* new UnknownInstrument({ codes: [...unknown].sort() });
    }

    yield* documents.transaction(
      Effect.gen(function* () {
        if (!(yield* empty(space))) {
          return yield* new AccountNotEmpty();
        }
        // The starter debt account and categories give way to the copy's.
        const debt = (diff.account ?? []).some((account) => account["type"] === "debt");
        const tags = (diff.tag ?? []).length > 0;
        const starter = (yield* documents.ofKinds(space, ["account", "tag"])).filter(({ kind }) =>
          kind === "account" ? debt : tags,
        );
        yield* sync
          .push(
            space,
            {
              ...Object.fromEntries(rows),
              // A push is strict and the user exists: the write is based on the present.
              user: [{ ...settings, id: space, changed: yield* seconds }],
              deletion: starter.map(({ id, kind }) => ({ object: kind, id })),
            },
            { mirror: true },
          )
          .pipe(refused);
        if (zenmoneyUser === undefined) {
          return;
        }
        // The account now matches ZenMoney's: what the two-way sync starts from.
        const imported = new Set(
          rows.flatMap(([kind, objects]) =>
            objects.map((object) => key(kind, Json.label(object["id"]))),
          ),
        );
        const marks: Array<Links.Synced> = [];
        for (const { data, id, kind } of yield* documents.ofKinds(space, synced)) {
          if (imported.has(key(kind, id))) {
            marks.push({ kind, id, hash: Links.hash(data) });
          }
        }
        yield* links.markMany(space, marks);
        yield* links.setLink(space, { cursor: diff.serverTimestamp, zenmoneyUser });
      }),
    );
    return Object.fromEntries(rows.map(([kind, objects]) => [kind, objects.length]));
  });

  return Importer.of({
    importAccount: Effect.fn("Importer.importAccount")(function* (space, token) {
      // Asked before ZenMoney is, so a refusal costs the token no trip.
      if (!(yield* empty(space))) {
        return yield* new AccountNotEmpty();
      }
      const diff = yield* client.diff(token, {
        currentClientTimestamp: yield* seconds,
        serverTimestamp: 0,
      });
      const user = owner(diff);
      const zenmoneyUser = Json.integer(user?.["id"]);
      if (user === undefined || zenmoneyUser === undefined) {
        return yield* new ZenMoneyClient.ZenMoneyUnavailable({ reason: "response" });
      }
      return yield* write(space, diff, user, zenmoneyUser);
    }),
    importDiff: Effect.fn("Importer.importDiff")(function* (space, diff, user) {
      if (!(yield* empty(space))) {
        return yield* new AccountNotEmpty();
      }
      return yield* write(space, diff, user, undefined);
    }),
  });
});

export const layer = Layer.effect(Importer, make);
