// ZenMoney's synchronisation protocol: one request pushes the client's changes and pulls
// everyone's since a cursor. Behaviour marked "probe" is recorded in testdata/probes; "inferred"
// and "not recorded" are ours (docs/protocol/unknowns.md).
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Money from "../money/Money.ts";
import type { DatabaseError } from "../persistence/Database.ts";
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
     * Answers one diff request of the user who owns `space`. `body` is the request's JSON object,
     * read with `Json.parse`.
     */
    readonly diff: (
      space: number,
      body: Json.Members,
    ) => Effect.Effect<Result, ValidationError | ServerError | DatabaseError>;
    /**
     * Applies objects as a client with a correct clock would send them, and reports nothing back,
     * so a server-side write goes through the same rules and side effects. `payload` is plain
     * JSON: arrays of objects by entity. Unlike a diff it is strict: an object's `changed` is the
     * stored time the caller based its edit on, and a newer stored one fails the whole push.
     * `mirror` is for a copy of a ZenMoney account (zenmoney/): its objects are old, so the rules
     * for what a client may create or delete, and what a new object is given, do not apply.
     * ZenMoney's own data can hold several debt accounts, for one; only creating a second one
     * through a diff is refused (probe 200).
     */
    readonly push: (
      space: number,
      payload: { readonly [kind: string]: ReadonlyArray<unknown> },
      options?: { readonly mirror?: boolean },
    ) => Effect.Effect<void, ValidationError | ServerError | Conflict | DatabaseError>;
  }
>()("aqmoney/server/sync/Sync") {}

/** The state of one request. */
interface Run {
  readonly space: number;
  /** Server time, unix seconds: the `changed` of everything the request writes. */
  readonly now: number;
  /** Server time minus the client's. */
  readonly offset: number;
  /** A stale object is a Conflict, not a silent drop. */
  readonly strict: boolean;
  /** The objects are a copy of a ZenMoney account's, taken as they are (see `push`). */
  readonly mirror: boolean;
  /** Accounts whose balance must be recomputed. */
  readonly touched: Set<string>;
  /** Accounts the client wrote in this request. */
  readonly pushed: Set<string>;
  /** Budget keys written in this request. */
  readonly budgets: Set<string>;
  // What `settle` follows up on once every pushed object is written.
  /** Tags the client wrote. */
  readonly tags: Set<string>;
  /** Merchants whose title changed. */
  readonly renamed: Set<string>;
  /** Accounts whose currency changed. */
  readonly redenominated: Set<string>;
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
  if (cursor === undefined) return yield* invalid("Wrong format of lastServerTimestamp");
  // Not recorded: the text for a malformed client time follows the cursor's.
  const client = timestamp(clientTimestamp);
  if (client === undefined) return yield* invalid("Wrong format of currentClientTimestamp");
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
    if (!Entities.isKind(key)) return yield* invalid(`Wrong format. Entity ${key} doesn't exist`);
  }
  const envelope: Envelope = { cursor, client, force: [...force] };
  return envelope;
});

/** A stored document moved to the client's clock: its `changed` is the only time it carries. */
const shiftChanged = (data: string, offset: number): string => {
  if (offset === 0) return data;
  const document = Json.parse(data);
  if (!Json.isMembers(document)) return data;
  const changed = Json.integer(document["changed"]);
  if (changed === undefined) return data;
  return Json.stringify({ ...document, changed: new Json.Num(String(changed - offset)) });
};

const make = Effect.gen(function* () {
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

  /**
   * The conflict rule: the incoming object wins unless its time, moved to the server clock, is
   * older than the stored one (probes 172-176). Equal times apply (probe 173).
   */
  const newer = (run: Run, object: Json.Members, stored: number) => {
    const changed = Math.trunc(Json.float(object["changed"]) ?? 0);
    const wins = changed + run.offset >= stored;
    return !wins && run.strict ? Effect.fail(new Conflict()) : Effect.succeed(wins);
  };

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
    // Writes to another user (a family member) are ignored: family accounting is not implemented.
    if (Json.integer(object["id"]) !== run.space) return;
    const id = String(run.space);
    const user = yield* users.load(run, id);
    if (user === undefined || !(yield* newer(run, object, user.changed))) return;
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
      ].flatMap((name) => (object[name] === undefined ? [] : [[name, object[name]]])),
    );
    const next = yield* users.overlay(user, settings);
    yield* users.save(run, id, { ...next, changed: run.now });
  });

  const putAccount = Effect.fn("Sync.putAccount")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("account", object);
    const type = text(object["type"]);
    if (!accountTypes.has(type)) return yield* wrongValue("type", label); // probe 202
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
      if (debts.length > 0) return yield* debtRule;
    }
    if (yield* skip(run, "account", id, object, stored?.changed)) return;
    // Seen by zerro; the message is not recorded.
    if (stored === undefined && type === "emoney" && !run.mirror) {
      return yield* wrongValue("type", label);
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
    // Inferred: the creations that sent balanceCorrectionType "request" came back with
    // enableCorrection true, the one that left it out kept false (probes 038, 087, 177). Updates
    // keep what was sent. The real rule is not known.
    const enableCorrection =
      stored === undefined && !run.mirror && object["balanceCorrectionType"] === "request"
        ? true
        : account.enableCorrection;
    run.touched.add(id);
    run.pushed.add(id);
    if (stored !== undefined && stored.instrument !== account.instrument) run.redenominated.add(id);
    yield* accounts.save(run, id, {
      ...account,
      enableCorrection,
      user: run.space,
      changed: run.now,
    });
  });

  const putTag = Effect.fn("Sync.putTag")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const stored = yield* tags.load(run, id);
    if (yield* skip(run, "tag", id, object, stored?.changed)) return;
    const tag = yield* tags.overlay(stored ?? Entities.newTag, object);
    run.tags.add(id);
    yield* tags.save(run, id, { ...tag, user: run.space, changed: run.now });
  });

  /**
   * Brings the tree back to two levels once every pushed tag is written, so a child may come before
   * its parent in a request. A tag goes under its topmost ancestor (probe 198), a moved parent's
   * children included. Not recorded: an unknown parent is dropped, and so is the pushed one that
   * closes a cycle.
   */
  const settleTags = Effect.fn("Sync.settleTags")(function* (run: Run) {
    if (run.tags.size === 0) return;
    const rows = yield* documents.ofKinds(run.space, ["tag"]);
    const all = yield* tags.readAll(rows.map((row) => row.data));
    const parents = new Map(all.map((tag) => [tag.id, tag.parent]));
    /** The topmost known ancestor, null for none; the tag itself when its ancestors lead back to it. */
    const top = (id: string): string | null => {
      const seen = new Set<string>();
      let found: string | null = null;
      for (
        let next = parents.get(id);
        next !== undefined && next !== null && parents.has(next) && !seen.has(next);
        next = parents.get(next)
      ) {
        if (next === id) return id;
        seen.add(next);
        found = next;
      }
      return found;
    };
    // Every cycle holds a pushed tag, so this cuts them all.
    for (const id of run.tags) if (top(id) === id) parents.set(id, null);
    for (const tag of all) {
      const parent = top(tag.id);
      if (parent !== tag.parent)
        yield* tags.save(run, tag.id, { ...tag, parent, changed: run.now });
    }
  });

  const putMerchant = Effect.fn("Sync.putMerchant")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const stored = yield* merchants.load(run, id);
    if (yield* skip(run, "merchant", id, object, stored?.changed)) return;
    const merchant = yield* merchants.overlay(stored ?? Entities.newMerchant, object);
    if (stored !== undefined && stored.title !== merchant.title) run.renamed.add(id);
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
      payee: legs.payee?.trim() || null,
      comment: legs.comment || null,
    };
  });

  /** A debt without a payee is refused (zerro); the message is not recorded. */
  const needsPayee = (label: string) =>
    invalid(`Invalid object ${label}. Debt operation should have "payee" filled`);

  const putReminder = Effect.fn("Sync.putReminder")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("reminder", object);
    // Inferred: a stale or deleted object is dropped before its relations are checked, so a client
    // that edited, offline, a row whose account another device deleted is not locked out of sync
    // by a relation error.
    const stored = yield* reminders.load(run, id);
    if (yield* skip(run, "reminder", id, object, stored?.changed)) return;
    const income = yield* referencedAccount(run, "reminder", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "reminder", object, "outcomeAccount");
    const reminder = yield* reminders.overlay(stored ?? Entities.newReminder, object);
    const legs = yield* fixLegs(run, reminder, income, outcome);
    let { points, step } = reminder;
    if (!run.mirror) {
      // Seen by zerro; the messages are not recorded.
      const debts = [income, outcome].filter((account) => account.type === "debt").length;
      if (debts === 2) return yield* wrongValue("incomeAccount", label);
      if (debts === 1 && legs.payee === null) return yield* needsPayee(label);
      if (reminder.interval === null) step = 0;
      else if (step === null || step <= 0) return yield* wrongValue("step", label);
      else if (points !== null && points.length > step) return yield* wrongValue("points", label);
      // zerro got [0] back for every list it sent. Only an empty one is replaced here: the wiki
      // documents lists such as [0, 2, 4], and [0] would lose the days of such a plan.
      if (points?.length === 0) points = [0];
    }
    yield* reminders.save(run, id, {
      ...reminder,
      ...legs,
      step,
      points,
      user: run.space,
      changed: run.now,
    });
  });

  const putMarker = Effect.fn("Sync.putMarker")(function* (run: Run, object: Json.Members) {
    const id = text(object["id"]);
    const label = objectLabel("reminderMarker", object);
    const stored = yield* markers.load(run, id);
    if (yield* skip(run, "reminderMarker", id, object, stored?.changed)) return; // see putReminder
    const income = yield* referencedAccount(run, "reminderMarker", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "reminderMarker", object, "outcomeAccount");
    const reminder = text(object["reminder"]);
    if (!(yield* documents.exists(run.space, "reminder", reminder))) {
      // Not recorded: the message follows the account relation's.
      return yield* new ValidationError({
        message: `Invalid relation "reminder" in object ${label}. Reminder ${reminder} doesn't exist`,
        details: {
          object: "reminderMarker",
          objectID: id,
          relation: "reminder",
          relationID: reminder,
        },
      });
    }
    // Not recorded: an unknown state and a date that is not a plain calendar date are refused.
    if (!markerStates.has(text(object["state"]))) return yield* wrongValue("state", label);
    const date = text(object["date"]);
    if (!isCalendarDate(date)) return yield* wrongValue("date", label);
    const marker = yield* markers.overlay(stored ?? Entities.newReminderMarker, object);
    const legs = yield* fixLegs(run, marker, income, outcome);
    yield* markers.save(run, id, { ...marker, ...legs, user: run.space, changed: run.now });
  });

  /** A soft delete, no tombstone (probe 206). */
  const deleteTransaction = Effect.fn("Sync.deleteTransaction")(function* (
    run: Run,
    transaction: Entities.Transaction,
  ) {
    for (const account of [transaction.incomeAccount, transaction.outcomeAccount]) {
      if (account !== null) run.touched.add(account);
    }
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
    if (stored?.deleted) return; // deletion is final (probes 180, 207)
    if (yield* skip(run, "transaction", id, object, stored?.changed)) return; // see putReminder
    const income = yield* referencedAccount(run, "transaction", object, "incomeAccount");
    const outcome = yield* referencedAccount(run, "transaction", object, "outcomeAccount");
    const sent = yield* transactions.overlay(stored ?? Entities.newTransaction, object);
    const legs = yield* fixLegs(run, sent, income, outcome);
    if (legs.income === 0n && legs.outcome === 0n) {
      if (Json.float(object["income"]) === 0 && Json.float(object["outcome"]) === 0) {
        // probe 189
        return yield* invalid(
          `Invalid object ${label}. Both "income" and "outcome" fields cannot be equal to zero`,
        );
      }
      // Amounts that only round to zero remove the transaction (zerro). ZenMoney drops the row;
      // a stored one is soft-deleted here, which the two-way sync can pass on.
      return yield* stored === undefined
        ? documents.tombstone(run.space, "transaction", id, run.now)
        : deleteTransaction(run, stored);
    }
    const debt = income.type === "debt" || outcome.type === "debt";
    if (debt && legs.payee === null && !sent.deleted && !run.mirror) {
      return yield* needsPayee(label);
    }
    const date = parseDate(sent.date);
    if (Option.isNone(date)) return yield* wrongValue("date", label); // message not recorded
    let reminderMarker = sent.reminderMarker;
    if (reminderMarker !== null) {
      const marker = yield* markers.load(run, reminderMarker);
      if (marker === undefined) {
        reminderMarker = null; // not recorded; treated like an unknown tag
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
      user: run.space,
      changed: run.now,
    };
    if (run.mirror) {
      // ZenMoney applied the rules below when the transaction was made.
    } else if (stored !== undefined) {
      transaction = {
        ...transaction,
        originalPayee: stored.originalPayee, // set on creation only (inferred)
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
        if (tag !== undefined) transaction = { ...transaction, tag: [tag] };
      }
    }
    for (const account of [
      stored?.incomeAccount,
      stored?.outcomeAccount,
      transaction.incomeAccount,
      transaction.outcomeAccount,
    ]) {
      if (account !== undefined && account !== null) run.touched.add(account);
    }
    yield* transactions.save(run, id, transaction);
  });

  const putBudget = Effect.fn("Sync.putBudget")(function* (run: Run, object: Json.Members) {
    const sent = yield* budgets.overlay(Entities.newBudget, object);
    // "2027-08-01T00:00:00Z" is stored as its date; "2027-08" and "08.01.2027" fail the whole
    // request with a 500 (probes 250-252). Inferred: an impossible calendar date such as
    // 2027-02-30 fails the same way.
    const date = sent.date.charAt(10) === "T" ? sent.date.slice(0, 10) : sent.date;
    if (!isCalendarDate(date)) return yield* new ServerError();
    if (
      sent.tag !== null &&
      sent.tag !== totalBudgetTag &&
      !(yield* documents.exists(run.space, "tag", sent.tag))
    ) {
      return; // a budget for a deleted or unknown tag is dropped silently (probe 212)
    }
    const key = Entities.budgetKey({ ...sent, date });
    if (run.budgets.has(key)) return yield* new ServerError(); // the same budget twice (probe 243)
    run.budgets.add(key);
    const stored = yield* budgets.load(run, key);
    if (stored !== undefined && !(yield* newer(run, object, stored.changed))) return;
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
    ) => Effect.Effect<void, ValidationError | ServerError | Conflict | DatabaseError>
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

  /** The balance of an account: startBalance (not a loan's or deposit's) plus incomes minus outcomes. */
  const balance = Effect.fn("Sync.balance")(function* (run: Run, account: Entities.Account) {
    const amounts = [
      account.type === "loan" || account.type === "deposit" ? 0n : account.startBalance,
    ];
    for (const movement of yield* documents.movements(run.space, account.id)) {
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
   * Recomputes the balance of every account the request touched. The one rule (inferred) matches
   * every recording, the debt account included. An account is sent back only if its balance
   * moved or the client wrote it (probes 173, 178).
   */
  const rebalance = Effect.fn("Sync.rebalance")(function* (run: Run) {
    for (const id of run.touched) {
      const account = yield* accounts.load(run, id);
      if (account === undefined) continue;
      const next = yield* balance(run, account);
      if (next === account.balance && !run.pushed.has(id)) continue;
      yield* accounts.save(run, id, {
        ...account,
        balance: next,
        changed: next === account.balance ? account.changed : run.now,
      });
    }
  });

  /** What the pushed objects change in others. It runs after them all, so it makes none of them stale. */
  const settle = Effect.fn("Sync.settle")(function* (run: Run) {
    yield* settleTags(run);
    // A merchant's new title becomes the payee of its transactions; originalPayee stays (zerro).
    for (const id of run.renamed) {
      const payee = (yield* merchants.load(run, id))?.title.trim() || null;
      if (payee === null) continue;
      const linked = yield* documents.byField(run.space, "transaction", "merchant", [id]);
      for (const transaction of yield* transactions.readAll(linked)) {
        if (transaction.deleted || transaction.payee === payee) continue;
        yield* transactions.save(run, transaction.id, { ...transaction, payee, changed: run.now });
      }
    }
    // An account's new currency becomes that of its transactions, amounts untouched (zerro). Not
    // recorded for reminders and markers; the same rule.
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
        if (row.deleted) continue;
        const moved = { ...row, ...(yield* currencies(row)), changed: run.now };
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
  });

  const tombstone = (run: Run, object: Entities.Kind, id: string) =>
    documents.tombstone(run.space, object, id, run.now);

  const without = (list: ReadonlyArray<string> | null, removed: ReadonlyArray<string>) => {
    const kept = (list ?? []).filter((item) => !removed.includes(item));
    return kept.length > 0 ? kept : null;
  };

  /**
   * Removes a tag and its children, each with a tombstone; transactions lose the tags, budgets of
   * the tags disappear without tombstones (probe 209).
   */
  const deleteTag = Effect.fn("Sync.deleteTag")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "tag", id))) return;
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

  /** Transactions get merchant null and payee null; originalPayee stays (probe 210). */
  const deleteMerchant = Effect.fn("Sync.deleteMerchant")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "merchant", id))) return;
    const using = (kind: Entities.Kind) => documents.byField(run.space, kind, "merchant", [id]);
    const linked = yield* transactions.readAll(yield* using("transaction"));
    if (!run.mirror) {
      // A live debt keeps its merchant: the deletion is ignored (zerro).
      const debts = new Set(
        (yield* accounts.readAll(
          yield* documents.byField(run.space, "account", "type", ["debt"]),
        )).map((account) => account.id),
      );
      const owed = linked.some(
        ({ deleted, incomeAccount, outcomeAccount }) =>
          !deleted && (debts.has(incomeAccount ?? "") || debts.has(outcomeAccount ?? "")),
      );
      if (owed) return;
    }
    yield* documents.remove(run.space, "merchant", id);
    yield* tombstone(run, "merchant", id);
    const cleared = { merchant: null, payee: null, changed: run.now };
    for (const transaction of linked) {
      yield* transactions.save(run, transaction.id, { ...transaction, ...cleared });
    }
    // Not recorded for reminders and markers; the same rule.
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
    if (ids.length === 0) return;
    const linked = yield* documents.byField(run.space, "transaction", "reminderMarker", ids);
    for (const transaction of yield* transactions.readAll(linked)) {
      // The link is cleared but `changed` stays, so other clients are not told (probe 211).
      yield* transactions.save(run, transaction.id, { ...transaction, reminderMarker: null });
    }
  });

  /** The reminder gets a tombstone, its markers vanish without one (probe 211). */
  const deleteReminder = Effect.fn("Sync.deleteReminder")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "reminder", id))) return;
    const own = yield* markers.readAll(
      yield* documents.byField(run.space, "reminderMarker", "reminder", [id]),
    );
    const ids = own.map((marker) => marker.id);
    for (const marker of ids) yield* documents.remove(run.space, "reminderMarker", marker);
    yield* unlinkMarkers(run, ids);
    yield* documents.remove(run.space, "reminder", id);
    yield* tombstone(run, "reminder", id);
  });

  /** Not recorded: handled like a reminder's markers, but with its own tombstone. */
  const deleteMarker = Effect.fn("Sync.deleteMarker")(function* (run: Run, id: string) {
    if (!(yield* documents.exists(run.space, "reminderMarker", id))) return;
    yield* unlinkMarkers(run, [id]);
    yield* documents.remove(run.space, "reminderMarker", id);
    yield* tombstone(run, "reminderMarker", id);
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
    if (account === undefined || (account.type === "debt" && !run.mirror)) return;
    yield* documents.remove(run.space, "account", id);
    yield* tombstone(run, "account", id);
    const on = (kind: Entities.Kind) => documents.onAccount(run.space, kind, id);
    for (const transaction of yield* transactions.readAll(yield* on("transaction"))) {
      const incomeGone = transaction.incomeAccount === id;
      const other = incomeGone ? transaction.outcomeAccount : transaction.incomeAccount;
      if (other === null || other === id) {
        yield* documents.remove(run.space, "transaction", transaction.id);
        // Inferred: an already soft-deleted one vanishes without a tombstone (probe 218 lists none).
        if (!transaction.deleted) yield* tombstone(run, "transaction", transaction.id);
        continue;
      }
      const remaining = yield* accounts.load(run, other);
      run.touched.add(other);
      const gone = incomeGone
        ? remaining?.type === "debt"
          ? { deleted: true, incomeAccount: null }
          : { incomeAccount: other, income: 0n, incomeInstrument: remaining?.instrument ?? 0 }
        : remaining?.type === "debt"
          ? { deleted: true, outcomeAccount: null }
          : { outcomeAccount: other, outcome: 0n, outcomeInstrument: remaining?.instrument ?? 0 };
      yield* transactions.save(run, transaction.id, { ...transaction, ...gone, changed: run.now });
    }
    // Not recorded: reminders and markers on the account are deleted (reminders with a tombstone).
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
    switch (object) {
      case "transaction": {
        const transaction = yield* transactions.load(run, id);
        if (transaction === undefined || transaction.deleted) return;
        return yield* deleteTransaction(run, transaction);
      }
      case "tag":
        return yield* deleteTag(run, id);
      case "merchant":
        return yield* deleteMerchant(run, id);
      case "reminder":
        return yield* deleteReminder(run, id);
      case "reminderMarker":
        return yield* deleteMarker(run, id);
      case "account":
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
      if (items === undefined || items === null) continue;
      // Not recorded: both messages mirror forceFetch's.
      if (!Array.isArray(items)) {
        return yield* invalid(`Wrong format of ${kind} field. It should be an array`);
      }
      for (const item of items) {
        if (!Json.isMembers(item)) {
          return yield* invalid(`Wrong format of ${kind} field. It should be an array of objects`);
        }
        const problem = validate(kind, item);
        if (problem !== undefined) return yield* problem;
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
    const rows = yield* documents.changedSince(run.space, envelope.cursor, envelope.force);
    const byKind = Map.groupBy(rows, (row) => row.kind);
    // Inferred: a full sync (cursor 0) carries no tombstones.
    const tombstones =
      envelope.cursor > 0 ? yield* documents.tombstonesSince(run.space, envelope.cursor) : [];
    // The documents are spliced in as stored: they are already ZenMoney's bytes.
    const lists = [
      ...Entities.kinds.map(
        (kind) =>
          [
            kind,
            (byKind.get(kind) ?? []).map((row) => shiftChanged(row.data, run.offset)),
          ] as const,
      ),
      [
        "deletion",
        tombstones.map(({ object, id, stamp }) =>
          Json.stringify({ object, user: run.space, id, stamp: stamp - run.offset }),
        ),
      ] as const,
    ];
    const body = [
      `"serverTimestamp":${run.now}`,
      ...lists.flatMap(([name, items]) =>
        items.length === 0 ? [] : [`"${name}":[${items.join(",")}]`],
      ),
    ].join(",");
    const result: Result = { body: `{${body}}`, count: rows.length }; // tombstones are not counted (probe 209)
    return result;
  });

  const start = (space: number, clientTime: number | undefined, strict: boolean, mirror = false) =>
    // The clock is read inside the transaction: the database runs one at a time, so a write
    // committed after this moment carries a time >= now and the inclusive cursor still finds it.
    Effect.map(Clock.currentTimeMillis, (millis): Run => {
      const now = Math.floor(millis / 1000);
      return {
        space,
        now,
        offset: clientTime === undefined ? 0 : now - clientTime,
        strict,
        mirror,
        touched: new Set(),
        pushed: new Set(),
        budgets: new Set(),
        tags: new Set(),
        renamed: new Set(),
        redenominated: new Set(),
      };
    });

  return Sync.of({
    diff: Effect.fn("Sync.diff")(function* (space: number, body: Json.Members) {
      const envelope = yield* parseEnvelope(body);
      return yield* documents
        .transaction(
          Effect.gen(function* () {
            const run = yield* start(space, envelope.client, false);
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
      options?: { readonly mirror?: boolean },
    ) {
      // Through JSON text, so numbers are read the way a request's are.
      const body = Json.parse(Json.stringify(payload));
      if (!Json.isMembers(body)) return;
      yield* documents.transaction(
        Effect.gen(function* () {
          const run = yield* start(space, undefined, true, options?.mirror);
          yield* apply(run, body);
        }),
      );
    }),
  });
});

export const layer = Layer.effect(Sync, make);
