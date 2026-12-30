// ZenMoney's synchronisation protocol: one request pushes the client's changes and pulls
// everyone's since a cursor. Behaviour marked "probe" is recorded in testdata/probes; "inferred"
// and "not recorded" are ours (docs/protocol/unknowns.md).
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { eq, or } from "drizzle-orm";

import * as Money from "../money/Money.ts";
import * as Database from "../persistence/Database.ts";
import { zenUsers } from "../persistence/schema/users.ts";
import * as Access from "./access.ts";
import * as Documents from "./Documents.ts";
import * as Entities from "./entities.ts";
import * as Json from "../json/Json.ts";
import * as TagSuggester from "./TagSuggester.ts";
import {
  isCalendarDate,
  objectLabel,
  parseDate,
  validate,
  ValidationError,
  wrongValue,
} from "./validation.ts";

/**
 * A request ZenMoney answers with its generic 500 "Server inner error" (probes 243, 250, 252).
 * Nothing of it is stored.
 */
export class ServerError extends Schema.TaggedError<ServerError>()("ServerError", {}) {
  override get message(): string {
    return "A request ZenMoney rejects with a server error";
  }
}

/** An object was changed after the caller read it; the caller should read again and retry. */
export class Conflict extends Schema.TaggedError<Conflict>()("Conflict", {}) {
  override get message(): string {
    return "The object was changed concurrently";
  }
}

/** A successful diff response. */
export interface Result {
  readonly body: string;
  /** Objects in the body, for the Object-Count header. */
  readonly count: number;
}

export class Sync extends Context.Service<
  Sync,
  {
    /**
     * Answers one diff request of a user of a space, under the rules of shared access
     * (sync/access.ts). `body` is the request's JSON object, read with `Json.parse`.
     */
    readonly diff: (
      caller: Access.Caller,
      body: Json.Members,
    ) => Effect.Effect<Result, ValidationError | ServerError | Database.DatabaseError>;
    /**
     * Applies objects as a client with a correct clock would send them, and reports nothing back,
     * so a server-side write goes through the same rules and side effects. `payload` is plain
     * JSON: arrays of objects by entity. Unlike a diff it is strict: an object's `changed` is the
     * stored time the caller based its edit on, and a newer stored one fails the whole push.
     * `mirror` is for a copy of a ZenMoney account (zenmoney/): its objects are old, so the rules
     * for what a client may create or delete, and what a new object is given, do not apply.
     * ZenMoney's own data can hold several debt accounts, for one; only creating a second one
     * through a diff is refused (probe 200). `user` makes it a write of that user of the space,
     * under the rules of shared access, where an object they may not change fails the push; without
     * it the write is the server's own and every account is open to it. `tombstoneMarkers` records
     * each removed reminder marker: ZenMoney sends nothing for one (probe 320), so a client that
     * holds it would keep it.
     */
    readonly push: (
      space: number,
      payload: { readonly [kind: string]: ReadonlyArray<unknown> },
      options?: {
        readonly mirror?: boolean;
        readonly user?: number;
        readonly tombstoneMarkers?: boolean;
      },
    ) => Effect.Effect<void, ValidationError | ServerError | Conflict | Database.DatabaseError>;
    /** The accounts personal to someone other than the caller (sync/access.ts). */
    readonly hidden: (
      caller: Access.Caller,
    ) => Effect.Effect<ReadonlySet<string>, Database.DatabaseError>;
  }
>()("aqmoney/server/sync/Sync") {}

/** The state of one request. */
interface Run {
  readonly space: number;
  /** The user who writes, undefined for the server's own writes, which no access rule limits. */
  readonly viewer: number | undefined;
  /** The current users of the space: the main user and the members. */
  readonly users: ReadonlySet<number>;
  /** The accounts personal to someone other than the viewer, as they were when the request began. */
  readonly hidden: ReadonlySet<string>;
  /** Server time, unix seconds: the `changed` of everything the request writes. */
  readonly now: number;
  /** Server time minus the client's. */
  readonly offset: number;
  /** A stale object is a Conflict, not a silent drop. */
  readonly strict: boolean;
  /** The objects are a copy of a ZenMoney account's, taken as they are (see `push`). */
  readonly mirror: boolean;
  /** A removed reminder marker leaves a tombstone (see `push`). */
  readonly tombstoneMarkers: boolean;
  /** Accounts whose balance must be recomputed. */
  readonly touched: Set<string>;
  /** Accounts the client wrote in this request. */
  readonly pushed: Set<string>;
  /**
   * True balance before this request's edits, for accounts whose `putAccount` overwrote the stored
   * `balance` field (or effective `startBalance` for brand-new accounts).
   */
  readonly baseBalance: Map<string, Money.Money>;
  /** Last written effective `startBalance` of an account touched by `putAccount` in this request. */
  readonly prevStart: Map<string, Money.Money>;
  /** Net balance movement accumulated by account/transaction edits in this request. */
  readonly delta: Map<string, Money.Money>;
  /** Accounts that must recompute from all stored movements (e.g. after `deleteAccount`). */
  readonly fullRecompute: Set<string>;
  /** Whether an account's holder (`role`) changed or a personal account was created. */
  hiddenChanged: boolean;
  /** Budget keys written in this request. */
  readonly budgets: Set<string>;
  // What `settle` follows up on once every pushed object is written.
  /** Tags the client wrote. */
  readonly tags: Set<string>;
  /** Merchants whose title changed. */
  readonly renamed: Set<string>;
  /** Accounts whose currency changed. */
  readonly redenominated: Set<string>;
  /** Reminders whose markers were set to `deleted` and may now have no live markers left. */
  readonly checkedReminders: Set<string>;
  /** Accounts whose holder (`role`) changed, so who may see their transactions did too. */
  readonly reassigned: Set<string>;
}

/** The tag AqMoney uses for a month's total budget. */
export const totalBudgetTag = "00000000-0000-0000-0000-000000000000";

const accountTypes = new Set(["cash", "ccard", "checking", "loan", "deposit", "emoney", "debt"]);
const markerStates = new Set(["planned", "processed", "deleted"]);

/**
 * The currency of each side: its account's (probes 186, 187), except that a debt is kept in the
 * currency of the account the money moved on, not in the debt account's (ZenMoney's wiki).
 */
const instruments = (income: Entities.Account, outcome: Entities.Account) => ({
  incomeInstrument:
    income.type === "debt" && outcome.type !== "debt" ? outcome.instrument : income.instrument,
  outcomeInstrument:
    outcome.type === "debt" && income.type !== "debt" ? income.instrument : outcome.instrument,
});

const invalid = (message: string) => new ValidationError({ message });

/** The string a value holds; "" for anything else. */
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A non-negative JSON number, truncated to whole seconds. */
const timestamp = (value: unknown): number | undefined => {
  const seconds = Json.float(value);
  return seconds === undefined || seconds < 0 ? undefined : Math.trunc(seconds);
};

interface Envelope {
  readonly cursor: number;
  readonly client: number;
  readonly force: ReadonlyArray<Entities.Kind>;
}

/** Reads the request's own fields, with ZenMoney's messages (probes 018-029). */
const parseEnvelope = Effect.fn("Sync.parseEnvelope")(function* (body: Json.Members) {
  const serverTimestamp = body["serverTimestamp"];
  if (serverTimestamp === undefined || serverTimestamp === null) {
    return yield* invalid("No time of the last synchronization (lastServerTimestamp) provided");
  }
  const clientTimestamp = body["currentClientTimestamp"];
  if (clientTimestamp === undefined || clientTimestamp === null) {
    return yield* invalid("No current client time (currentClientTimestamp) provided");
  }
  const cursor = timestamp(serverTimestamp);
  if (cursor === undefined) {
    return yield* invalid("Wrong format of lastServerTimestamp");
  }
  // Not recorded: the text for a malformed client time follows the cursor's.
  const client = timestamp(clientTimestamp);
  if (client === undefined) {
    return yield* invalid("Wrong format of currentClientTimestamp");
  }
  const force = new Set<Entities.Kind>();
  const forceFetch = body["forceFetch"];
  if (forceFetch !== undefined && forceFetch !== null) {
    if (!Array.isArray(forceFetch)) {
      return yield* invalid("Wrong format of forceFetch field. It should be an array");
    }
    for (const item of forceFetch) {
      const name = Json.label(item);
      if (!Entities.isKind(name)) {
        return yield* invalid(`Wrong format of forceFetch field. Entity ${name} doesn't exist`);
      }
      force.add(name);
    }
  }
  for (const key of Object.keys(body).sort()) {
    if (["serverTimestamp", "currentClientTimestamp", "forceFetch", "deletion"].includes(key)) {
      continue;
    }
    if (!Entities.isKind(key)) {
      return yield* invalid(`Wrong format. Entity ${key} doesn't exist`);
    }
  }
  const envelope: Envelope = { cursor, client, force: [...force] };
  return envelope;
});

/** A stored document moved to the client's clock: its `changed` is the only time it carries. */
const shiftChanged = (data: string, storedChanged: number, offset: number): string => {
  if (offset === 0) {
    return data;
  }
  // Stored documents are flat JSON objects produced by Json.stringify. Because quotes inside JSON
  // string values are always escaped (`\"`), an unescaped `"changed":<n>` bounded by `{`/`,` and
  // `,`/`}` can only be the top-level field. Fall back to full parse/stringify if anything differs.
  const needle = `"changed":${storedChanged}`;
  const index = data.indexOf(needle);
  if (index > 0 && data.indexOf(needle, index + 1) === -1) {
    const prev = data.charCodeAt(index - 1);
    const next = data.charCodeAt(index + needle.length);
    if ((prev === 123 || prev === 44) && (next === 44 || next === 125)) {
      return `${data.slice(0, index)}"changed":${storedChanged - offset}${data.slice(index + needle.length)}`;
    }
  }
  const document = Json.parse(data);
  if (!Json.isMembers(document)) {
    return data;
  }
  const changed = Json.integer(document["changed"]);
  if (changed === undefined) {
    return data;
  }
  return Json.stringify({ ...document, changed: new Json.Num(String(changed - offset)) });
};

/** Formats collected rows and tombstones into ZenMoney's diff JSON response. */
const formatCollect = (
  space: number,
  viewer: number,
  now: number,
  offset: number,
  cursor: number,
  hidden: ReadonlySet<string>,
  changedRows: ReadonlyArray<{
    readonly kind: string;
    readonly changed: number;
    readonly data: string;
  }>,
  storedTombstones: ReadonlyArray<Documents.Tombstone>,
): Result => {
  const rows: Array<{ readonly kind: string; readonly changed: number; readonly data: string }> =
    [];
  // What the viewer may no longer see goes out as a deletion, so it leaves their device (ours:
  // what ZenMoney sends is not known).
  const withdrawn: Array<Documents.Tombstone> = [];
  for (const row of changedRows) {
    const data = Access.view(hidden, row.kind, row.data);
    if (data !== undefined) {
      rows.push({ kind: row.kind, changed: row.changed, data });
    } else if (cursor > 0) {
      const document = Json.parse(row.data);
      const id = Json.isMembers(document) ? Json.label(document["id"]) : "";
      withdrawn.push({ object: row.kind, id, stamp: now });
    }
  }
  const byKind = Map.groupBy(rows, (row) => row.kind);
  // ZenMoney's clients read the first user as the signed-in one (ZenMoney's order, the web app's
  // useUser), so the caller's own comes first and the other users of the space after.
  const isSelf = (row: { readonly data: string }) => {
    const user = Json.parse(row.data);
    return Json.isMembers(user) && Json.integer(user["id"]) === viewer;
  };
  const users = byKind.get("user") ?? [];
  if (users.length > 1) {
    byKind.set("user", [...users.filter(isSelf), ...users.filter((row) => !isSelf(row))]);
  }
  const tombstones = cursor > 0 ? [...storedTombstones, ...withdrawn] : [];
  // The documents are spliced in as stored: they are already ZenMoney's bytes.
  const lists = [
    ...Entities.kinds.map(
      (kind) =>
        [
          kind,
          (byKind.get(kind) ?? []).map((row) =>
            kind === "country" ? row.data : shiftChanged(row.data, row.changed, offset),
          ),
        ] as const,
    ),
    [
      "deletion",
      tombstones.map(({ object, id, stamp }) =>
        Json.stringify({ object, user: space, id, stamp: stamp - offset }),
      ),
    ] as const,
  ];
  const body = [
    `"serverTimestamp":${now}`,
    ...lists.flatMap(([name, items]) =>
      items.length === 0 ? [] : [`"${name}":[${items.join(",")}]`],
    ),
  ].join(",");
  return { body: `{${body}}`, count: rows.length }; // tombstones are not counted (probe 209)
};

/** A loan's or deposit's startBalance is metadata only and excluded from its balance (probe 306). */
const effectiveStart = (type: string, startBalance: Money.Money): Money.Money =>
  type === "loan" || type === "deposit" ? 0n : startBalance;

const addDelta = (run: Run, accountId: string | null | undefined, amount: Money.Money) => {
  if (accountId === null || accountId === undefined || amount === 0n) {
    return;
  }
  run.delta.set(accountId, (run.delta.get(accountId) ?? 0n) + amount);
};

/** Records the exact net balance change on every account a transaction edit touches. */
const recordTransactionDelta = (
  run: Run,
  before: Entities.Transaction | undefined,
  after: Entities.Transaction | undefined,
) => {
  if (before !== undefined && !before.deleted) {
    addDelta(run, before.incomeAccount, -before.income);
    addDelta(run, before.outcomeAccount, before.outcome);
  }
  if (after !== undefined && !after.deleted) {
    addDelta(run, after.incomeAccount, after.income);
    addDelta(run, after.outcomeAccount, -after.outcome);
  }
};

/** True when a diff body carries no entity writes or deletions (only valid empty arrays or null/absent). */
const isReadOnlyPull = (body: Json.Members): boolean =>
  Entities.writeOrder.every((kind) => {
    const value = body[kind];
    return value === undefined || value === null || (Array.isArray(value) && value.length === 0);
  }) &&
  (!Array.isArray(body["deletion"]) || body["deletion"].length === 0);

/**
 * An object the writer may not change: it is on another user's personal account. A diff ignores
 * it, as ZenMoney ignores writes to another user; a server-side write for a user fails.
 */
const refused = (run: Run, label: string) =>
  run.strict
    ? Effect.fail(
        new ValidationError({
          message: `Invalid object ${label}. It is on another user's personal account`,
        }),
      )
    : Effect.void;

/** Whether the writer may not touch an object with these money sides (see `refused`). */
const closedTo = (run: Run, sides: Parameters<typeof Access.exposure>[1]) =>
  run.viewer !== undefined && Access.exposure(run.hidden, sides) !== "open";

/**
 * The conflict rule: the incoming object wins unless its time, moved to the server clock, is
 * older than the stored one (probes 172-176). Equal times apply (probe 173).
 */
const newer = (run: Run, object: Json.Members, stored: number) => {
  const changed = Math.trunc(Json.float(object["changed"]) ?? 0);
  const wins = changed + run.offset >= stored;
  return !wins && run.strict ? Effect.fail(new Conflict()) : Effect.succeed(wins);
};

/** Who an object is credited to: its creator, kept on updates. */
const author = (run: Run, stored: { readonly user: number } | undefined) =>
  stored?.user ?? run.viewer ?? run.space;

const without = (list: ReadonlyArray<string> | null, removed: ReadonlyArray<string>) => {
  const kept = (list ?? []).filter((item) => !removed.includes(item));
  return kept.length > 0 ? kept : null;
};

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const documents = yield* Documents.Documents;
  const suggester = yield* TagSuggester.TagSuggester;

  /** The documents of one kind, as typed values. A stored document that does not decode is a defect. */
  const entity = <T extends { readonly changed: number }, E extends object>(
    kind: Entities.Kind,
    schema: Schema.Codec<T, E>,
  ) => {
    const decode = Schema.decodeUnknownEffect(schema);
    const encode = Schema.encodeEffect(schema);
    const read = (data: string) =>
      Effect.suspend(() => decode(Json.parse(data))).pipe(Effect.orDie);
    return {
      readAll: (rows: ReadonlyArray<string>) => Effect.forEach(rows, read),
      load: (run: Run, id: string) =>
        documents
          .get(run.space, kind, id)
          .pipe(
            Effect.flatMap((data) => (data === undefined ? Effect.succeed(undefined) : read(data))),
          ),
      /** Stores the value under its own `changed`. */
      save: (run: Run, id: string, value: T) =>
        encode(value).pipe(
          Effect.orDie,
          Effect.flatMap((encoded) =>
            documents.put(run.space, kind, id, value.changed, Json.stringify(encoded)),
          ),
        ),
      /**
       * `base` with the properties the client sent. They passed `validate`, so a value that still
       * does not decode (a number too large to be one) is a defect, and ZenMoney's generic 500.
       */
      overlay: (base: T, object: Json.Members) =>
        encode(base).pipe(
          Effect.flatMap((encoded) => decode({ ...encoded, ...object })),
          Effect.orDie,
        ),
    };
  };

  const users = entity("user", Entities.User);
  const accounts = entity("account", Entities.Account);
  const tags = entity("tag", Entities.Tag);
  const merchants = entity("merchant", Entities.Merchant);
  const budgets = entity("budget", Entities.Budget);
  const reminders = entity("reminder", Entities.Reminder);
  const markers = entity("reminderMarker", Entities.ReminderMarker);
  const transactions = entity("transaction", Entities.Transaction);
  const sharedInstruments = entity("instrument", Entities.Instrument);

  /** Exchange rates of the shared instruments, by instrument id. */
  const rates = Effect.fn("Sync.rates")(function* () {
    const rows = yield* documents.ofKinds(Documents.shared, ["instrument"]);
    const list = yield* sharedInstruments.readAll(rows.map((row) => row.data));
    return new Map(list.map((instrument) => [instrument.id, instrument.rate]));
  });

  /**
   * Whether an incoming object must be ignored: its id was deleted for good, or it is older than
   * the stored one. `stored` is the stored object's `changed`, undefined when there is none.
   */
  const skip = (
    run: Run,
    kind: Entities.Kind,
    id: string,
    object: Json.Members,
    stored: number | undefined,
  ) =>
    stored === undefined
      ? // Inferred: a tombstoned id is final, like a soft-deleted transaction. What ZenMoney does
        // with a re-pushed hard-deleted id is not recorded.
        documents.tombstoned(run.space, kind, id)
      : Effect.map(newer(run, object, stored), (wins) => !wins);

  const putUser = Effect.fn("Sync.putUser")(function* (run: Run, object: Json.Members) {
    // A user writes their own settings only; writes to another user are ignored.
    const self = run.viewer ?? run.space;
    if (Json.integer(object["id"]) !== self) {
      return;
    }
    const id = String(self);
    const user = yield* users.load(run, id);
    if (user === undefined || !(yield* newer(run, object, user.changed))) {
      return;
    }
    // Only the settings a user edits in the app (inferred); identity, login and subscription
    // stay the server's.
    const settings = Object.fromEntries(
      [
        "currency",
        "monthStartDay",
        "isForecastEnabled",
        "planBalanceMode",
        "planSettings",
        "countryCode",
        "country",
      ]
        // A member's currency follows the main user's: budgets are shared and kept in it.
        .filter((name) => name !== "currency" || self === run.space)
        .flatMap((name) => (object[name] === undefined ? [] : [[name, object[name]]])),
    );
    const next = yield* users.overlay(user, settings);
    yield* users.save(run, id, { ...next, changed: run.now });
    if (!run.mirror && next.currency !== user.currency) {
      // Changing the user's main currency moves the debt account to it and converts existing
      // budgets at the current rates, rounded to whole units (probes 298, 299).
      const debts = yield* accounts.readAll(
        yield* documents.byField(run.space, "account", "type", ["debt"]),
      );
      for (const debt of debts) {
        if (debt.instrument === next.currency) {
          continue;
        }
        yield* accounts.save(run, debt.id, {
          ...debt,
          instrument: next.currency,
          changed: run.now,
        });
        run.touched.add(debt.id);
        run.pushed.add(debt.id);
      }
      const rateById = yield* rates();
      const oldRate = rateById.get(user.currency);
      const newRate = rateById.get(next.currency);
      if (oldRate !== undefined && newRate !== undefined && oldRate > 0 && newRate > 0) {
        const convert = (amount: Money.Money): Money.Money =>
          amount === 0n
            ? 0n
            : BigInt(Math.round(((Number(amount) / 10_000) * oldRate) / newRate)) * 10_000n;
        const rows = yield* documents.ofKinds(run.space, ["budget"]);
        for (const budget of yield* budgets.readAll(rows.map((row) => row.data))) {
          const income = convert(budget.income);
          const outcome = convert(budget.outcome);
          if (income === budget.income && outcome === budget.outcome) {
            continue;
          }
          yield* budgets.save(run, Entities.budgetKey(budget), {
            ...budget,
            income,
            outcome,
            changed: run.now,
          });
        }
      }
    }
  });

  const putAccount = Effect.fn("Sync.putAccount")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("account", object);
    const type = text(object["type"]);
    if (!accountTypes.has(type)) {
      return yield* wrongValue("type", label);
    } // probe 202
    const stored = yield* accounts.load(run, id);
    // probe 200
    const debtRule = invalid(
      `Invalid object ${label}. It is not allowed to create several user debt accounts or change type of existed one`,
    );
    if (stored !== undefined && (stored.type === "debt") !== (type === "debt")) {
      return yield* debtRule;
    }
    if (stored === undefined && type === "debt" && !run.mirror) {
      const debts = yield* documents.byField(run.space, "account", "type", ["debt"]);
      if (debts.length > 0) {
        return yield* debtRule;
      }
    }
    if (run.viewer !== undefined && run.hidden.has(id)) {
      return yield* refused(run, label);
    }
    if (yield* skip(run, "account", id, object, stored?.changed)) {
      return;
    }
    // probe 266
    if (
      !run.mirror &&
      ((stored === undefined && type === "emoney") ||
        (stored !== undefined && (stored.type === "emoney") !== (type === "emoney")))
    ) {
      return yield* invalid(
        `Invalid object ${label}. It is not allowed to create emoney account on client or change type of existed one`,
      );
    }
    const sent = yield* accounts.overlay(stored ?? Entities.newAccount, object);
    // A client cannot change the debt account's currency (zerro).
    const account =
      stored?.type === "debt" && !run.mirror ? { ...sent, instrument: stored.instrument } : sent;
    if (
      (type === "loan" || type === "deposit") &&
      (account.startDate === null ||
        account.endDateOffset === null ||
        account.endDateOffsetInterval === null ||
        account.capitalization === null ||
        account.percent === null ||
        account.payoffStep === null)
    ) {
      // probe 201
      return yield* invalid(
        `Invalid object ${label}. Loan or deposit account should have startDate, endDateOffset, endDateOffsetInterval, capitalization, percent and payoffStep filled`,
      );
    }
    // A deposit whose term is whole years written in months is normalized to years (probe 306).
    const normalized =
      !run.mirror &&
      type === "deposit" &&
      account.endDateOffsetInterval === "month" &&
      account.endDateOffset !== null &&
      account.endDateOffset > 0 &&
      account.endDateOffset % 12 === 0
        ? {
            ...account,
            endDateOffset: account.endDateOffset / 12,
            endDateOffsetInterval: "year",
          }
        : account;
    // Whenever balanceCorrectionType "request" is sent (creation or update), enableCorrection comes
    // back true (probes 038, 087, 177, 331); without it, enableCorrection keeps what was sent.
    const enableCorrection =
      !run.mirror && object["balanceCorrectionType"] === "request"
        ? true
        : normalized.enableCorrection;
    // Null items in syncID are dropped; an empty list becomes null (probe 334).
    const keptSyncId = normalized.syncID?.filter((item) => item !== "");
    const syncID = keptSyncId !== undefined && keptSyncId.length > 0 ? keptSyncId : null;
    // A holder is a user of the space, or none; anything else keeps the stored one. The server's
    // own writes (an import) keep what they bring.
    const role =
      run.viewer === undefined || normalized.role === null || run.users.has(normalized.role)
        ? normalized.role
        : (stored?.role ?? null);
    run.touched.add(id);
    run.pushed.add(id);
    const nextStart = effectiveStart(normalized.type, normalized.startBalance);
    if (!run.baseBalance.has(id)) {
      if (stored === undefined) {
        run.baseBalance.set(id, nextStart);
      } else {
        run.baseBalance.set(id, stored.balance);
        addDelta(run, id, nextStart - effectiveStart(stored.type, stored.startBalance));
      }
    } else {
      addDelta(run, id, nextStart - (run.prevStart.get(id) ?? 0n));
    }
    run.prevStart.set(id, nextStart);
    if (stored !== undefined && stored.instrument !== normalized.instrument) {
      run.redenominated.add(id);
    }
    if (stored !== undefined && stored.role !== role) {
      run.reassigned.add(id);
      run.hiddenChanged = true;
    } else if (stored === undefined && role !== null) {
      run.hiddenChanged = true;
    }
    yield* accounts.save(run, id, {
      ...normalized,
      role,
      syncID,
      enableCorrection,
      user: author(run, stored),
      changed: run.now,
    });
  });

  const putTag = Effect.fn("Sync.putTag")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const stored = yield* tags.load(run, id);
    if (yield* skip(run, "tag", id, object, stored?.changed)) {
      return;
    }
    const tag = yield* tags.overlay(stored ?? Entities.newTag, object);
    run.tags.add(id);
    yield* tags.save(run, id, { ...tag, user: run.space, changed: run.now });
  });

  /**
   * Validates tag parent relations and brings the tree back to two levels once every pushed tag is
   * written, so a child may come before its parent in a request. An unknown parent is a 400
   * validation error (probe 304); a self-reference is cleared to null (probe 323); a cycle cuts
   * the first pushed tag in the cycle (probe 305); a tag moved under another takes its children
   * along (probes 198, 303).
   */
  const settleTags = Effect.fn("Sync.settleTags")(function* (run: Run) {
    if (run.tags.size === 0) {
      return;
    }
    const rows = yield* documents.ofKinds(run.space, ["tag"]);
    const all = yield* tags.readAll(rows.map((row) => row.data));
    const parents = new Map(all.map((tag) => [tag.id, tag.parent]));
    for (const id of run.tags) {
      const parent = parents.get(id);
      if (parent !== undefined && parent !== null && parent !== id && !parents.has(parent)) {
        return yield* new ValidationError({
          message: `Invalid relation "parent" in object Tag. Tag ${parent} doesn't exist`,
          details: {
            object: "tag",
            objectID: id,
            relation: "tag",
            relationID: parent,
          },
        });
      }
    }
    /** The topmost known ancestor, null for none; the tag itself when its ancestors lead back to it. */
    const top = (id: string): string | null => {
      const seen = new Set<string>();
      let found: string | null = null;
      for (
        let next = parents.get(id);
        next !== undefined && next !== null && parents.has(next) && !seen.has(next);
        next = parents.get(next)
      ) {
        if (next === id) {
          return id;
        }
        seen.add(next);
        found = next;
      }
      return found;
    };
    // Every cycle holds a pushed tag, so this cuts them all.
    for (const id of run.tags) {
      if (top(id) === id) {
        parents.set(id, null);
      }
    }
    for (const tag of all) {
      const parent = top(tag.id);
      if (parent !== tag.parent) {
        yield* tags.save(run, tag.id, { ...tag, parent, changed: run.now });
      }
    }
  });

  const putMerchant = Effect.fn("Sync.putMerchant")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const stored = yield* merchants.load(run, id);
    if (yield* skip(run, "merchant", id, object, stored?.changed)) {
      return;
    }
    const merchant = yield* merchants.overlay(stored ?? Entities.newMerchant, object);
    if (stored !== undefined && stored.title !== merchant.title) {
      run.renamed.add(id);
    }
    yield* merchants.save(run, id, { ...merchant, user: run.space, changed: run.now });
  });

  /** The account a property references, or ZenMoney's relation error (probe 185). */
  const referencedAccount = Effect.fn("Sync.referencedAccount")(function* (
    run: Run,
    kind: "transaction" | "reminder" | "reminderMarker",
    object: Json.Members,
    property: "incomeAccount" | "outcomeAccount",
  ) {
    const id = text(object[property]);
    const account = yield* accounts.load(run, id);
    if (account === undefined) {
      return yield* new ValidationError({
        message: `Invalid relation "${property}" in object ${objectLabel(kind, object)}. Account ${id} doesn't exist`,
        details: {
          object: kind,
          objectID: text(object["id"]),
          relation: "account",
          relationID: id,
        },
      });
    }
    return account;
  });

  /**
   * The rewrites ZenMoney makes to money sides: instruments follow the accounts, amounts are
   * absolute (probe 188), unknown tags and merchants are dropped (195, 196), a payee is trimmed
   * and an empty payee or comment is null (zerro).
   */
  const fixLegs = Effect.fn("Sync.fixLegs")(function* (
    run: Run,
    legs: {
      readonly income: Money.Money;
      readonly outcome: Money.Money;
      readonly tag: ReadonlyArray<string> | null;
      readonly merchant: string | null;
      readonly payee: string | null;
      readonly comment: string | null;
    },
    income: Entities.Account,
    outcome: Entities.Account,
  ) {
    const known = yield* Effect.filter(legs.tag ?? [], (tag) =>
      documents.exists(run.space, "tag", tag),
    );
    const merchant =
      legs.merchant !== null && (yield* documents.exists(run.space, "merchant", legs.merchant))
        ? legs.merchant
        : null;
    return {
      ...instruments(income, outcome),
      income: Money.abs(legs.income),
      outcome: Money.abs(legs.outcome),
      tag: known.length > 0 ? known : null,
      merchant,
      // Empty payee becomes null; a non-blank payee is trimmed; whitespace-only stays as sent
      // (probes 269, 300, 324). Empty comment becomes null; spaces stay (probe 300).
      payee:
        legs.payee === null || legs.payee === ""
          ? null
          : legs.payee.trim() === ""
            ? legs.payee
            : legs.payee.trim(),
      comment: legs.comment || null,
    };
  });

  const putReminder = Effect.fn("Sync.putReminder")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("reminder", object);
    // Inferred: a stale or deleted object is dropped before its relations are checked, so a client
    // that edited, offline, a row whose account another device deleted is not locked out of sync
    // by a relation error.
    const stored = yield* reminders.load(run, id);
    if (yield* skip(run, "reminder", id, object, stored?.changed)) {
      return;
    }
    const income = yield* referencedAccount(run, "reminder", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "reminder", object, "outcomeAccount");
    const sides = { incomeAccount: income.id, outcomeAccount: outcome.id };
    if ((stored !== undefined && closedTo(run, stored)) || closedTo(run, sides)) {
      return yield* refused(run, label);
    }
    const reminder = yield* reminders.overlay(stored ?? Entities.newReminder, object);
    const legs = yield* fixLegs(run, reminder, income, outcome);
    let { points, step } = reminder;
    if (!run.mirror) {
      const debts = [income, outcome].filter((account) => account.type === "debt").length;
      if (debts === 2) {
        return yield* invalid("Transfers between debt accounts are unsupported.");
      } // probe 270
      if (debts === 1 && legs.payee === null) {
        return yield* invalid(`Debt reminder ${id} requires payee`);
      } // probe 271
      if (reminder.interval === null) {
        step = 0;
        points = [0];
      } else if (step === null || step <= 0) {
        // probe 272
        return yield* invalid(
          `Invalid object ${label}. Reminder with interval != null should have a positive step`,
        );
      } else {
        // Only a "day" schedule keeps custom points when every offset is in [0, step) and there
        // are at most `step` of them; other intervals and invalid lists become [0] (probes 273, 289).
        const limit = step;
        const keep =
          reminder.interval === "day" &&
          points !== null &&
          points.length > 0 &&
          points.length <= limit &&
          points.every((point) => point >= 0 && point < limit);
        if (!keep) {
          points = [0];
        }
      }
    }
    yield* reminders.save(run, id, {
      ...reminder,
      ...legs,
      step,
      points,
      user: author(run, stored),
      changed: run.now,
    });
  });

  const putMarker = Effect.fn("Sync.putMarker")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("reminderMarker", object);
    const stored = yield* markers.load(run, id);
    if (yield* skip(run, "reminderMarker", id, object, stored?.changed)) {
      return;
    } // see putReminder
    const income = yield* referencedAccount(run, "reminderMarker", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "reminderMarker", object, "outcomeAccount");
    const sides = { incomeAccount: income.id, outcomeAccount: outcome.id };
    if ((stored !== undefined && closedTo(run, stored)) || closedTo(run, sides)) {
      return yield* refused(run, label);
    }
    const reminder = text(object["reminder"]);
    if (!(yield* documents.exists(run.space, "reminder", reminder))) {
      // A marker for an already-deleted reminder is silently dropped (probe 310); an unknown
      // reminder that never existed is a 400 validation error (probe 274).
      if (yield* documents.tombstoned(run.space, "reminder", reminder)) {
        return;
      }
      return yield* new ValidationError({
        message: `Unknown reminder in reminderMarker ${id}`,
        details: {
          object: "reminderMarker",
          objectID: id,
          relation: "reminder",
          relationID: reminder,
        },
      });
    }
    // probes 275, 276
    if (!markerStates.has(text(object["state"]))) {
      return yield* wrongValue("state", label);
    }
    const date = text(object["date"]);
    if (!isCalendarDate(date)) {
      return yield* wrongValue("date", label);
    }
    const marker = yield* markers.overlay(stored ?? Entities.newReminderMarker, object);
    const legs = yield* fixLegs(run, marker, income, outcome);
    yield* markers.save(run, id, {
      ...marker,
      ...legs,
      user: author(run, stored),
      changed: run.now,
    });
    if (!run.mirror && marker.state === "deleted") {
      run.checkedReminders.add(reminder);
    }
  });

  /** A soft delete, no tombstone (probe 206). */
  const deleteTransaction = Effect.fn("Sync.deleteTransaction")(function* (
    run: Run,
    transaction: Entities.Transaction,
  ) {
    for (const account of [transaction.incomeAccount, transaction.outcomeAccount]) {
      if (account !== null) {
        run.touched.add(account);
      }
    }
    recordTransactionDelta(run, transaction, undefined);
    yield* transactions.save(run, transaction.id, {
      ...transaction,
      deleted: true,
      changed: run.now,
    });
  });

  const putTransaction = Effect.fn("Sync.putTransaction")(function* (
    run: Run,
    object: Json.Members,
  ) {
    const id = text(object["id"]);
    const label = objectLabel("transaction", object);
    const stored = yield* transactions.load(run, id);
    if (stored?.deleted) {
      return;
    } // deletion is final (probes 180, 207)
    if (yield* skip(run, "transaction", id, object, stored?.changed)) {
      return;
    } // see putReminder
    const income = yield* referencedAccount(run, "transaction", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "transaction", object, "outcomeAccount");
    if (run.viewer !== undefined) {
      // A new transfer may go to any account, another user's personal one included (ZenMoney's
      // help); nothing else may touch one, and such a transfer is read-only once made.
      const seen = Access.exposure(run.hidden, {
        incomeAccount: income.id,
        outcomeAccount: outcome.id,
      });
      // Into the hidden account only: money never leaves one through another user.
      const transferOut =
        stored === undefined &&
        seen === "partial" &&
        run.hidden.has(income.id) &&
        income.type !== "debt" &&
        outcome.type !== "debt";
      if ((stored !== undefined && closedTo(run, stored)) || (seen !== "open" && !transferOut)) {
        return yield* refused(run, label);
      }
    }
    const sent = yield* transactions.overlay(stored ?? Entities.newTransaction, object);
    const legs = yield* fixLegs(run, sent, income, outcome);
    if (legs.income === 0n && legs.outcome === 0n) {
      if (Json.float(object["income"]) === 0 && Json.float(object["outcome"]) === 0) {
        // probe 189
        return yield* invalid(
          `Invalid object ${label}. Both "income" and "outcome" fields cannot be equal to zero`,
        );
      }
      // Amounts that only round to zero are dropped without a tombstone on creation (probe 301);
      // updating an existing transaction to tiny removes it with a tombstone (probe 331).
      if (stored === undefined) {
        return;
      }
      for (const account of [stored.incomeAccount, stored.outcomeAccount]) {
        if (account !== null) {
          run.touched.add(account);
        }
      }
      recordTransactionDelta(run, stored, undefined);
      yield* documents.remove(run.space, "transaction", id);
      yield* tombstone(run, "transaction", id);
      return;
    }
    const debt = income.type === "debt" || outcome.type === "debt";
    if (debt && legs.payee === null && !sent.deleted && !run.mirror) {
      // probe 268
      return yield* invalid(
        `Invalid object ${label}. Debt transaction should have "payee" field set`,
      );
    }
    const date = parseDate(sent.date);
    if (Option.isNone(date)) {
      return yield* wrongValue("date", label);
    } // probe 277
    let reminderMarker = sent.reminderMarker;
    if (reminderMarker !== null) {
      const marker = yield* markers.load(run, reminderMarker);
      if (marker === undefined) {
        reminderMarker = null; // probe 302
      } else if (marker.state !== "processed") {
        // probe 205
        yield* markers.save(run, marker.id, { ...marker, state: "processed", changed: run.now });
      }
    }
    const transfer = income.id !== outcome.id && !debt;
    let transaction: Entities.Transaction = {
      ...sent,
      ...legs,
      // One account on both sides keeps the expense (probe 190).
      income:
        income.id === outcome.id && legs.income !== 0n && legs.outcome !== 0n ? 0n : legs.income,
      date: date.value,
      reminderMarker,
      // A transfer between own accounts loses its payee (probe 217).
      payee: transfer ? null : legs.payee,
      user: author(run, stored),
      changed: run.now,
    };
    if (run.mirror) {
      // ZenMoney applied the rules below when the transaction was made.
    } else if (stored !== undefined) {
      transaction = {
        ...transaction,
        created: stored.created, // set on creation only (probe 331)
        originalPayee: stored.originalPayee, // set on creation only (probe 331)
        // Op amounts sent as null came back as 0 after an update (probe 173).
        opIncome: transaction.opIncome ?? 0n,
        opOutcome: transaction.opOutcome ?? 0n,
      };
    } else {
      const originalPayee = transaction.originalPayee ?? transaction.payee; // probes 124, 183
      transaction = { ...transaction, originalPayee };
      // A new transaction with a payee and neither tag nor merchant gets a suggested tag (probes
      // 183, 195, 196); a debt transaction does not (probe 203). Inferred: on creation only, or
      // an update could never clear a category.
      const sentTag = object["tag"];
      const untagged = !Array.isArray(sentTag) || sentTag.length === 0;
      const payee = transaction.payee ?? "";
      if (
        !transfer &&
        !debt &&
        (payee !== "" || (originalPayee ?? "") !== "") &&
        untagged &&
        object["merchant"] === null
      ) {
        const tag = yield* suggester.suggest(run.space, {
          payee,
          originalPayee: originalPayee ?? "",
          mcc: transaction.mcc,
        });
        if (tag !== undefined) {
          transaction = { ...transaction, tag: [tag] };
        }
      }
    }
    for (const account of [
      stored?.incomeAccount,
      stored?.outcomeAccount,
      transaction.incomeAccount,
      transaction.outcomeAccount,
    ]) {
      if (account !== undefined && account !== null) {
        run.touched.add(account);
      }
    }
    recordTransactionDelta(run, stored, transaction);
    yield* transactions.save(run, id, transaction);
  });

  const putBudget = Effect.fn("Sync.putBudget")(function* (run: Run, object: Json.Members) {
    const sent = yield* budgets.overlay(Entities.newBudget, object);
    // "2027-08-01T00:00:00Z" is stored as its date; "2027-08" and "08.01.2027" fail the whole
    // request with a 500 (probes 250-252); a YYYY-MM-DD impossible calendar date such as
    // "2027-02-30" is a 400 validation error (probe 282).
    const date = sent.date.charAt(10) === "T" ? sent.date.slice(0, 10) : sent.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return yield* new ServerError();
    }
    if (!isCalendarDate(date)) {
      return yield* wrongValue("date", objectLabel("budget", object));
    }
    if (
      sent.tag !== null &&
      sent.tag !== totalBudgetTag &&
      !(yield* documents.exists(run.space, "tag", sent.tag))
    ) {
      return; // a budget for a deleted or unknown tag is dropped silently (probe 212)
    }
    const key = Entities.budgetKey({ ...sent, date });
    if (run.budgets.has(key)) {
      return yield* new ServerError();
    } // the same budget twice (probe 243)
    run.budgets.add(key);
    const stored = yield* budgets.load(run, key);
    if (stored !== undefined && !(yield* newer(run, object, stored.changed))) {
      return;
    }
    const budget = stored === undefined ? sent : yield* budgets.overlay(stored, object);
    yield* budgets.save(run, key, {
      ...budget,
      date,
      // The forecast flags are not taken from a client: true came back false (probe 244). A null
      // tag and the all-zero tag are separate budgets (241, 242); amounts keep their sign (236)
      // and are rounded to four places (237); nothing is derived from parent or child budgets
      // (238-240).
      isIncomeForecast: false,
      isOutcomeForecast: false,
      user: run.space,
      changed: run.now,
    });
  });

  const put: Record<
    Entities.WritableKind,
    (
      run: Run,
      object: Json.Members,
    ) => Effect.Effect<void, ValidationError | ServerError | Conflict | Database.DatabaseError>
  > = {
    user: putUser,
    account: putAccount,
    tag: putTag,
    merchant: putMerchant,
    reminder: putReminder,
    reminderMarker: putMarker,
    transaction: putTransaction,
    budget: putBudget,
  };

  /**
   * The balance of an account: startBalance (not a loan's or deposit's, probe 306) plus incomes
   * minus outcomes. A debt account converts movements in other currencies at the shared
   * instruments' rates and rounds to two decimal places (probes 291, 298, 299).
   */
  const balance = Effect.fn("Sync.balance")(function* (run: Run, account: Entities.Account) {
    const movements = yield* documents.movements(run.space, account.id);
    if (
      account.type === "debt" &&
      movements.some(
        (movement) =>
          (movement.incomeAccount === account.id &&
            movement.incomeInstrument !== account.instrument) ||
          (movement.outcomeAccount === account.id &&
            movement.outcomeInstrument !== account.instrument),
      )
    ) {
      const rateById = yield* rates();
      const targetRate = rateById.get(account.instrument);
      if (targetRate !== undefined && targetRate > 0) {
        let total = Number(account.startBalance) / 10_000;
        for (const movement of movements) {
          if (movement.incomeAccount === account.id) {
            const amount = Number(Option.getOrThrow(Money.parse(movement.income))) / 10_000;
            const rate = rateById.get(movement.incomeInstrument) ?? targetRate;
            total += (amount * rate) / targetRate;
          }
          if (movement.outcomeAccount === account.id) {
            const amount = Number(Option.getOrThrow(Money.parse(movement.outcome))) / 10_000;
            const rate = rateById.get(movement.outcomeInstrument) ?? targetRate;
            total -= (amount * rate) / targetRate;
          }
        }
        return BigInt(Math.round(total * 100)) * 100n;
      }
    }
    const amounts = [
      account.type === "loan" || account.type === "deposit" ? 0n : account.startBalance,
    ];
    for (const movement of movements) {
      // The documents were written by this engine, so their amounts parse.
      if (movement.incomeAccount === account.id) {
        amounts.push(Option.getOrThrow(Money.parse(movement.income)));
      }
      if (movement.outcomeAccount === account.id) {
        amounts.push(-Option.getOrThrow(Money.parse(movement.outcome)));
      }
    }
    // A sum out of range is a defect: the push fails and nothing unreadable is stored.
    return Option.getOrThrow(Money.sum(amounts));
  });

  /**
   * Recomputes the balance of every account the request touched. Normal accounts apply the exact
   * incremental movement delta from this request in O(1) without scanning transaction history;
   * debt accounts (which convert multi-currency movements at current exchange rates) and accounts
   * affected by account deletion recompute from stored movements. An account is sent back only if
   * its balance moved or the client wrote it (probes 173, 178).
   */
  const rebalance = Effect.fn("Sync.rebalance")(function* (run: Run) {
    for (const id of run.touched) {
      const account = yield* accounts.load(run, id);
      if (account === undefined) {
        continue;
      }
      const next =
        account.type === "debt" || run.fullRecompute.has(id)
          ? yield* balance(run, account)
          : Option.getOrThrow(
              Money.sum([run.baseBalance.get(id) ?? account.balance, run.delta.get(id) ?? 0n]),
            );
      // When the client pushed the account with the exact computed balance, `putAccount` already
      // saved it with `changed: run.now`, so skip a redundant SQLite write.
      if (next === account.balance) {
        continue;
      }
      yield* accounts.save(run, id, {
        ...account,
        balance: next,
        changed: run.now,
      });
    }
  });

  /** What the pushed objects change in others. It runs after them all, so it makes none of them stale. */
  const settle = Effect.fn("Sync.settle")(function* (run: Run) {
    yield* settleTags(run);
    // A merchant's new title becomes the payee of its transactions, reminders and markers;
    // originalPayee stays (probes 293, 316).
    for (const id of run.renamed) {
      const payee = (yield* merchants.load(run, id))?.title.trim() || null;
      if (payee === null) {
        continue;
      }
      const linked = (kind: Entities.Kind) => documents.byField(run.space, kind, "merchant", [id]);
      for (const transaction of yield* transactions.readAll(yield* linked("transaction"))) {
        if (transaction.deleted || transaction.payee === payee) {
          continue;
        }
        yield* transactions.save(run, transaction.id, { ...transaction, payee, changed: run.now });
      }
      for (const reminder of yield* reminders.readAll(yield* linked("reminder"))) {
        if (reminder.payee === payee) {
          continue;
        }
        yield* reminders.save(run, reminder.id, { ...reminder, payee, changed: run.now });
      }
      for (const marker of yield* markers.readAll(yield* linked("reminderMarker"))) {
        if (marker.payee === payee) {
          continue;
        }
        yield* markers.save(run, marker.id, { ...marker, payee, changed: run.now });
      }
    }
    // An account's new currency becomes that of its transactions, reminders and markers, amounts
    // untouched (probes 294, 317).
    for (const id of run.redenominated) {
      const currencies = Effect.fnUntraced(function* (row: {
        readonly incomeAccount: string | null;
        readonly outcomeAccount: string | null;
      }) {
        const income = yield* accounts.load(run, row.incomeAccount ?? "");
        const outcome = yield* accounts.load(run, row.outcomeAccount ?? "");
        return income === undefined || outcome === undefined ? {} : instruments(income, outcome);
      });
      const on = (kind: Entities.Kind) => documents.onAccount(run.space, kind, id);
      for (const row of yield* transactions.readAll(yield* on("transaction"))) {
        if (row.deleted) {
          continue;
        }
        // Transactions take the new instrument without bumping `changed` (probes 294, 295).
        const moved = { ...row, ...(yield* currencies(row)) };
        yield* transactions.save(run, row.id, moved);
      }
      for (const row of yield* reminders.readAll(yield* on("reminder"))) {
        const moved = { ...row, ...(yield* currencies(row)), changed: run.now };
        yield* reminders.save(run, row.id, moved);
      }
      for (const row of yield* markers.readAll(yield* on("reminderMarker"))) {
        const moved = { ...row, ...(yield* currencies(row)), changed: run.now };
        yield* markers.save(run, row.id, moved);
      }
    }
    // Who may see what is on an account follows its holder: everything on a reassigned account is
    // stamped anew, so every client reads it again under the new rule (sync/access.ts).
    for (const id of run.reassigned) {
      const on = (kind: Entities.Kind) => documents.onAccount(run.space, kind, id);
      for (const row of yield* transactions.readAll(yield* on("transaction"))) {
        yield* transactions.save(run, row.id, { ...row, changed: run.now });
      }
      for (const row of yield* reminders.readAll(yield* on("reminder"))) {
        yield* reminders.save(run, row.id, { ...row, changed: run.now });
      }
      for (const row of yield* markers.readAll(yield* on("reminderMarker"))) {
        yield* markers.save(run, row.id, { ...row, changed: run.now });
      }
    }
    // A reminder whose markers are all `deleted` is deleted with a reminder tombstone (probes 290, 315).
    for (const id of run.checkedReminders) {
      yield* pruneReminder(run, id);
    }
  });

  const tombstone = (run: Run, object: Entities.Kind, id: string) =>
    documents.tombstone(run.space, object, id, run.now);

  /**
   * Removes a tag and its children, each with a tombstone; transactions lose the tags, budgets of
   * the tags disappear without tombstones (probe 209).
   */
  const deleteTag = Effect.fn("Sync.deleteTag")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "tag", id))) {
      return;
    }
    const children = yield* tags.readAll(
      yield* documents.byField(run.space, "tag", "parent", [id]),
    );
    const ids = [id, ...children.map((child) => child.id)];
    for (const tag of ids) {
      yield* documents.remove(run.space, "tag", tag);
      yield* tombstone(run, "tag", tag);
    }
    const orphans = yield* budgets.readAll(
      yield* documents.byField(run.space, "budget", "tag", ids),
    );
    for (const budget of orphans) {
      yield* documents.remove(run.space, "budget", Entities.budgetKey(budget));
    }
    const tagged = (kind: Entities.Kind) => documents.withAnyTag(run.space, kind, ids);
    for (const transaction of yield* transactions.readAll(yield* tagged("transaction"))) {
      yield* transactions.save(run, transaction.id, {
        ...transaction,
        tag: without(transaction.tag, ids),
        changed: run.now,
      });
    }
    // Not recorded: reminders and markers get the same treatment as transactions.
    for (const reminder of yield* reminders.readAll(yield* tagged("reminder"))) {
      yield* reminders.save(run, reminder.id, {
        ...reminder,
        tag: without(reminder.tag, ids),
        changed: run.now,
      });
    }
    for (const marker of yield* markers.readAll(yield* tagged("reminderMarker"))) {
      yield* markers.save(run, marker.id, {
        ...marker,
        tag: without(marker.tag, ids),
        changed: run.now,
      });
    }
  });

  /**
   * Transactions, reminders and markers get merchant null and payee null; originalPayee stays
   * (probes 210, 319). With a live debt transaction the merchant is kept and re-sent alongside
   * its tombstone (probe 292). Once the debt transaction is soft-deleted, deleting the merchant
   * hard-deletes that debt transaction with a tombstone (probe 308).
   */
  const deleteMerchant = Effect.fn("Sync.deleteMerchant")(function* (run: Run, id: string) {
    const merchant = yield* merchants.load(run, id);
    if (merchant === undefined) {
      return;
    }
    const using = (kind: Entities.Kind) => documents.byField(run.space, kind, "merchant", [id]);
    const linked = yield* transactions.readAll(yield* using("transaction"));
    const debts = new Set(
      (yield* accounts.readAll(
        yield* documents.byField(run.space, "account", "type", ["debt"]),
      )).map((account) => account.id),
    );
    const isDebt = ({ incomeAccount, outcomeAccount }: Entities.Transaction) =>
      debts.has(incomeAccount ?? "") || debts.has(outcomeAccount ?? "");
    if (!run.mirror) {
      const owed = linked.some((transaction) => !transaction.deleted && isDebt(transaction));
      if (owed) {
        yield* tombstone(run, "merchant", id);
        yield* merchants.save(run, id, { ...merchant, changed: run.now });
        for (const transaction of linked) {
          if (transaction.deleted) {
            continue;
          }
          yield* transactions.save(run, transaction.id, { ...transaction, changed: run.now });
        }
        return;
      }
    }
    yield* documents.remove(run.space, "merchant", id);
    yield* tombstone(run, "merchant", id);
    const cleared = { merchant: null, payee: null, changed: run.now };
    for (const transaction of linked) {
      if (transaction.deleted && isDebt(transaction)) {
        yield* documents.remove(run.space, "transaction", transaction.id);
        yield* tombstone(run, "transaction", transaction.id);
        continue;
      }
      yield* transactions.save(run, transaction.id, { ...transaction, ...cleared });
    }
    for (const reminder of yield* reminders.readAll(yield* using("reminder"))) {
      yield* reminders.save(run, reminder.id, { ...reminder, ...cleared });
    }
    for (const marker of yield* markers.readAll(yield* using("reminderMarker"))) {
      yield* markers.save(run, marker.id, { ...marker, ...cleared });
    }
  });

  /** Clears the markers from the transactions made of them. */
  const unlinkMarkers = Effect.fn("Sync.unlinkMarkers")(function* (
    run: Run,
    ids: ReadonlyArray<string>,
  ) {
    if (ids.length === 0) {
      return;
    }
    const linked = yield* documents.byField(run.space, "transaction", "reminderMarker", ids);
    for (const transaction of yield* transactions.readAll(linked)) {
      // The link is cleared but `changed` stays, so other clients are not told (probe 211).
      yield* transactions.save(run, transaction.id, { ...transaction, reminderMarker: null });
    }
  });

  /** The reminder gets a tombstone, its markers vanish without one (probe 211). */
  const deleteReminder = Effect.fn("Sync.deleteReminder")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "reminder", id))) {
      return;
    }
    const own = yield* markers.readAll(
      yield* documents.byField(run.space, "reminderMarker", "reminder", [id]),
    );
    const ids = own.map((marker) => marker.id);
    for (const marker of ids) {
      yield* documents.remove(run.space, "reminderMarker", marker);
    }
    yield* unlinkMarkers(run, ids);
    yield* documents.remove(run.space, "reminder", id);
    yield* tombstone(run, "reminder", id);
  });

  /** Deletes a reminder once none of its remaining markers is planned or processed (probes 290, 315, 320). */
  const pruneReminder = Effect.fn("Sync.pruneReminder")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "reminder", id))) {
      return;
    }
    const own = yield* markers.readAll(
      yield* documents.byField(run.space, "reminderMarker", "reminder", [id]),
    );
    if (!own.some((marker) => marker.state !== "deleted")) {
      yield* deleteReminder(run, id);
    }
  });

  /**
   * Removes a marker without a tombstone; if its reminder has no live markers left, the reminder
   * is deleted with a tombstone (probe 320).
   */
  const deleteMarker = Effect.fn("Sync.deleteMarker")(function* (run: Run, id: string) {
    const marker = yield* markers.load(run, id);
    if (marker === undefined) {
      return;
    }
    yield* unlinkMarkers(run, [id]);
    yield* documents.remove(run.space, "reminderMarker", id);
    if (run.tombstoneMarkers) {
      yield* tombstone(run, "reminderMarker", id);
    }
    if (!run.mirror) {
      yield* pruneReminder(run, marker.reminder);
    }
  });

  /**
   * Probes 218, 231: the account gets a tombstone; its income and expense transactions are
   * deleted with tombstones; a transfer to another account becomes an income or expense of the
   * remaining account (both account fields are it, the gone side's amount is 0); a debt
   * transaction becomes deleted with the gone account field null. Balances of the remaining
   * accounts are recomputed.
   */
  const deleteAccount = Effect.fn("Sync.deleteAccount")(function* (run: Run, id: string) {
    const account = yield* accounts.load(run, id);
    // The debt account cannot be deleted: ignored, as ZenMoney does (zerro).
    if (account === undefined || (account.type === "debt" && !run.mirror)) {
      return;
    }
    yield* documents.remove(run.space, "account", id);
    yield* tombstone(run, "account", id);
    const on = (kind: Entities.Kind) => documents.onAccount(run.space, kind, id);
    for (const transaction of yield* transactions.readAll(yield* on("transaction"))) {
      const incomeGone = transaction.incomeAccount === id;
      const other = incomeGone ? transaction.outcomeAccount : transaction.incomeAccount;
      if (other === null || other === id) {
        yield* documents.remove(run.space, "transaction", transaction.id);
        // Inferred: an already soft-deleted one vanishes without a tombstone (probe 218 lists none).
        if (!transaction.deleted) {
          yield* tombstone(run, "transaction", transaction.id);
        }
        continue;
      }
      const remaining = yield* accounts.load(run, other);
      run.touched.add(other);
      run.fullRecompute.add(other);
      // A live debt transaction becomes deleted with the gone account null (probe 218); an
      // already soft-deleted one collapses onto the remaining account like a transfer (probe 311).
      const liveDebt = !transaction.deleted && remaining?.type === "debt";
      const gone = incomeGone
        ? liveDebt
          ? { deleted: true, incomeAccount: null }
          : { incomeAccount: other, income: 0n, incomeInstrument: remaining?.instrument ?? 0 }
        : liveDebt
          ? { deleted: true, outcomeAccount: null }
          : { outcomeAccount: other, outcome: 0n, outcomeInstrument: remaining?.instrument ?? 0 };
      yield* transactions.save(run, transaction.id, { ...transaction, ...gone, changed: run.now });
    }
    // Reminders on the account get tombstones; markers vanish without one (probes 311, 322).
    for (const reminder of yield* reminders.readAll(yield* on("reminder"))) {
      yield* deleteReminder(run, reminder.id);
    }
    for (const marker of yield* markers.readAll(yield* on("reminderMarker"))) {
      yield* deleteMarker(run, marker.id);
    }
  });

  /** Carries out one entry of `deletion`. Unknown objects and ids are accepted silently (probes 030, 208). */
  const applyDeletion = Effect.fn("Sync.applyDeletion")(function* (
    run: Run,
    object: string,
    id: string,
  ) {
    const label = `${object} ${id}`;
    switch (object) {
      case "transaction": {
        const transaction = yield* transactions.load(run, id);
        if (transaction === undefined || transaction.deleted) {
          return;
        }
        if (closedTo(run, transaction)) {
          return yield* refused(run, label);
        }
        return yield* deleteTransaction(run, transaction);
      }
      case "tag":
        return yield* deleteTag(run, id);
      case "merchant":
        return yield* deleteMerchant(run, id);
      case "reminder": {
        const reminder = yield* reminders.load(run, id);
        if (reminder !== undefined && closedTo(run, reminder)) {
          return yield* refused(run, label);
        }
        return yield* deleteReminder(run, id);
      }
      case "reminderMarker": {
        const marker = yield* markers.load(run, id);
        if (marker !== undefined && closedTo(run, marker)) {
          return yield* refused(run, label);
        }
        return yield* deleteMarker(run, id);
      }
      case "account":
        if (run.viewer !== undefined && run.hidden.has(id)) {
          return yield* refused(run, label);
        }
        return yield* deleteAccount(run, id);
      // A budget is not deleted: a deletion of an existing one by "<tag>#<date>" left it in place
      // (probes 262, 263). Clients clear a budget by writing zero amounts without locks, which is
      // stored like any budget (probes 235, 264). The user and the dictionaries are never deleted
      // through a diff.
    }
  });

  /** Writes the pushed arrays in dependency order, then the deletions, then derived balances. */
  const apply = Effect.fn("Sync.apply")(function* (run: Run, body: Json.Members) {
    for (const kind of Entities.writeOrder) {
      const items = body[kind];
      if (items === undefined || items === null) {
        continue;
      }
      // probes 279, 280
      if (!Array.isArray(items)) {
        return yield* invalid(`Wrong format of ${kind}. It should be an array`);
      }
      for (const item of items) {
        if (!Json.isMembers(item)) {
          return yield* invalid(`Wrong format of ${kind} object`);
        }
        const problem = validate(kind, item);
        if (problem !== undefined) {
          return yield* problem;
        }
        yield* put[kind](run, item);
      }
    }
    yield* settle(run);
    const deletion = body["deletion"];
    if (Array.isArray(deletion)) {
      // Malformed entries are skipped, like unknown objects (probe 030).
      for (const item of deletion) {
        if (Json.isMembers(item)) {
          yield* applyDeletion(run, Json.label(item["object"]), Json.label(item["id"]));
        }
      }
    }
    yield* rebalance(run);
  });

  /**
   * Every object changed at or after the cursor (inclusive: probes 095, 099), the forced entities
   * in full, and the tombstones since the cursor. Times are moved to the client's clock.
   */
  const collect = Effect.fn("Sync.collect")(function* (run: Run, envelope: Envelope) {
    // Re-read hidden accounts only if this request changed account holders.
    const hidden = run.hiddenChanged
      ? yield* hiddenTo(run.space, run.viewer ?? run.space, run.users)
      : run.hidden;
    const changedRows = yield* documents.changedSince(run.space, envelope.cursor, envelope.force);
    // Inferred: a full sync (cursor 0) carries no tombstones.
    const storedTombstones =
      envelope.cursor > 0 ? yield* documents.tombstonesSince(run.space, envelope.cursor) : [];
    return formatCollect(
      run.space,
      run.viewer ?? run.space,
      run.now,
      run.offset,
      envelope.cursor,
      hidden,
      changedRows,
      storedTombstones,
    );
  });

  /** The current users of a space: the main user and the members (users/Members.ts). */
  const usersOf = (space: number) =>
    db
      .select({ id: zenUsers.id })
      .from(zenUsers)
      .where(or(eq(zenUsers.id, space), eq(zenUsers.parent, space)))
      .pipe(
        Effect.map((rows) => new Set(rows.map((row) => row.id))),
        Database.failed("read the users of a space"),
      );

  /** The accounts personal to someone other than `viewer` (sync/access.ts). */
  const hiddenTo = Effect.fn("Sync.hiddenTo")(function* (
    space: number,
    viewer: number,
    users: ReadonlySet<number>,
  ) {
    // One user has nobody to hide anything from.
    if (users.size < 2) {
      return new Set<string>();
    }
    const rows = yield* documents.ofKinds(space, ["account"]);
    return Access.hiddenAccounts(
      viewer,
      users,
      yield* accounts.readAll(rows.map((row) => row.data)),
    );
  });

  const start = Effect.fnUntraced(function* (
    space: number,
    viewer: number | undefined,
    clientTime: number | undefined,
    strict: boolean,
    mirror: boolean = false,
    tombstoneMarkers: boolean = false,
  ) {
    const users = yield* usersOf(space);
    const hidden = viewer === undefined ? new Set<string>() : yield* hiddenTo(space, viewer, users);
    // The clock is read inside the transaction: the database runs one at a time, so a write
    // committed after this moment carries a time >= now and the inclusive cursor still finds it.
    return yield* Effect.map(Clock.currentTimeMillis, (millis): Run => {
      const now = Math.floor(millis / 1000);
      return {
        space,
        viewer,
        users,
        hidden,
        now,
        offset: clientTime === undefined ? 0 : now - clientTime,
        strict,
        mirror,
        tombstoneMarkers,
        touched: new Set(),
        pushed: new Set(),
        baseBalance: new Map(),
        prevStart: new Map(),
        delta: new Map(),
        fullRecompute: new Set(),
        hiddenChanged: false,
        budgets: new Set(),
        tags: new Set(),
        renamed: new Set(),
        redenominated: new Set(),
        checkedReminders: new Set(),
        reassigned: new Set(),
      };
    });
  });

  /** Read-only pull path: skips write transactions and returns in zero SQL reads when clean. */
  const pullOnly = Effect.fn("Sync.pullOnly")(function* (
    caller: Access.Caller,
    envelope: Envelope,
  ) {
    const cacheable = envelope.force.length === 0 && envelope.cursor > 0;
    if (cacheable && (yield* documents.isCleanSince(caller.space, envelope.cursor))) {
      const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
      return { body: `{"serverTimestamp":${now}}`, count: 0 } satisfies Result;
    }
    const seq = yield* documents.writeSeq;
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const changedRows = yield* documents.changedSince(
      caller.space,
      envelope.cursor,
      envelope.force,
    );
    const storedTombstones =
      envelope.cursor > 0 ? yield* documents.tombstonesSince(caller.space, envelope.cursor) : [];
    if (changedRows.length === 0 && storedTombstones.length === 0) {
      if (cacheable) {
        yield* documents.markCleanFrom(caller.space, envelope.cursor, seq);
      }
      return { body: `{"serverTimestamp":${now}}`, count: 0 } satisfies Result;
    }
    const users = yield* usersOf(caller.space);
    const hidden = yield* hiddenTo(caller.space, caller.user, users);
    return formatCollect(
      caller.space,
      caller.user,
      now,
      now - envelope.client,
      envelope.cursor,
      hidden,
      changedRows,
      storedTombstones,
    );
  });

  return Sync.of({
    hidden: Effect.fn("Sync.hidden")(function* (caller: Access.Caller) {
      return yield* hiddenTo(caller.space, caller.user, yield* usersOf(caller.space));
    }),
    diff: Effect.fn("Sync.diff")(function* (caller: Access.Caller, body: Json.Members) {
      const envelope = yield* parseEnvelope(body);
      if (isReadOnlyPull(body)) {
        return yield* pullOnly(caller, envelope);
      }
      return yield* documents
        .transaction(
          Effect.gen(function* () {
            const run = yield* start(caller.space, caller.user, envelope.client, false);
            yield* apply(run, body);
            return yield* collect(run, envelope);
          }),
        )
        .pipe(
          // Only a strict push fails this way.
          Effect.catchTag("Conflict", (conflict) => Effect.die(conflict)),
        );
    }),
    push: Effect.fn("Sync.push")(function* (
      space: number,
      payload: unknown,
      options?: {
        readonly mirror?: boolean;
        readonly user?: number;
        readonly tombstoneMarkers?: boolean;
      },
    ) {
      // Through JSON text, so numbers are read the way a request's are.
      const body = Json.parse(Json.stringify(payload));
      if (!Json.isMembers(body)) {
        return;
      }
      yield* documents.transaction(
        Effect.gen(function* () {
          const run = yield* start(
            space,
            options?.user,
            undefined,
            true,
            options?.mirror,
            options?.tombstoneMarkers,
          );
          yield* apply(run, body);
        }),
      );
    }),
  });
});

export const layer = Layer.effect(Sync, make);
