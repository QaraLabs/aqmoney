// Writes what a bank plugin returned into a user's data, through the sync engine only, so the
// checks, the derived balances, the category suggestion and the diff cursor behave as for any
// client. Every rule here is ours: how ZenMoney's app and server merge a bank's statement is not
// public (docs/protocol/unknowns.md, "Bank import").
import { randomUUID } from "node:crypto";

import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import * as Money from "../money/Money.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as Sync from "../sync/Sync.ts";
import type { ValidationError } from "../sync/validation.ts";
import type { Movement, Output, PluginAccount, PluginTransaction } from "./protocol.ts";

/** An account of the statement is in a currency that has no instrument here. */
export class UnknownCurrency extends Schema.TaggedError<UnknownCurrency>()("UnknownCurrency", {
  code: Schema.String,
}) {
  override get message(): string {
    return `No instrument for currency ${this.code}`;
  }
}

/** A loan or a deposit came without its start date or its term. */
export class IncompleteAccount extends Schema.TaggedError<IncompleteAccount>()(
  "IncompleteAccount",
  { type: Schema.String },
) {
  override get message(): string {
    return `The plugin sent a ${this.type} without its start date and term`;
  }
}

/** What an import did. */
export interface Summary {
  readonly accountsCreated: number;
  readonly accountsMatched: number;
  readonly transactionsCreated: number;
  /** Holds that settled. */
  readonly transactionsUpdated: number;
  readonly duplicates: number;
  /** What a transaction here cannot say: no account of the statement, no amount, zero. */
  readonly skipped: number;
}

export class Statements extends Context.Service<
  Statements,
  {
    /**
     * Imports a plugin's result into `space`, all of it or nothing. `company` is ZenMoney's id
     * of the bank, for the accounts it creates.
     */
    readonly importOutput: (
      space: number,
      company: number | null,
      output: Output,
    ) => Effect.Effect<
      Summary,
      | UnknownCurrency
      | IncompleteAccount
      | ValidationError
      | Sync.ServerError
      | Sync.Conflict
      | DatabaseError
    >;
  }
>()("aqmoney/server/banks/Statements") {}

const Writes = Schema.Struct({
  account: Schema.Array(Entities.Account),
  transaction: Schema.Array(Entities.Transaction),
});
const encodeWrites = Schema.encodeEffect(Writes);
const decodeAccount = Schema.decodeUnknownEffect(Entities.Account);
const decodeTransaction = Schema.decodeUnknownEffect(Entities.Transaction);

/** A stored document was validated when it was written. */
const stored = <T, E>(decode: (value: unknown) => Effect.Effect<T, E>, text: string) =>
  Effect.suspend(() => decode(Json.parse(text))).pipe(Effect.orDie);

/**
 * The last four characters of each card or account number: the form the `syncID` of a ZenMoney
 * account has. ZenPlugins widens the mask when two numbers of a result share their last four;
 * this does not, so two such cards of one currency are one account.
 */
const shortSyncIds = (ids: PluginAccount["syncIds"]): ReadonlyArray<string> => {
  const short = (ids ?? []).map((id) => Json.label(id).replaceAll(" ", "").slice(-4));
  return [...new Set(short.filter((id) => id !== ""))];
};

/** ZenMoney's account types. A plugin's `investment` has none: it becomes `checking`. */
const accountType = (type: string): string =>
  ["ccard", "checking", "deposit", "loan", "cash"].includes(type) ? type : "checking";

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** The calendar date in the server's time zone (TZ), as the app takes the device's. */
const localDate = (time: Date): string => {
  return `${pad(time.getFullYear(), 4)}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
};

/** A plugin's timestamp; undefined when it is none. */
const timeOf = (text: string | null | undefined): Date | undefined => {
  const time = new Date(text ?? "");
  return Number.isNaN(time.getTime()) ? undefined : time;
};

// What the `source` of an imported transaction says. Only imported ones are ever joined into a
// transfer, and only when a bank called one of the two a transfer.
const fromBank = "bank";
const fromBankTransfer = "bank:transfer";

/** An income or an expense: one account on both sides. */
const oneSided = (transaction: Entities.Transaction): boolean =>
  transaction.incomeAccount === transaction.outcomeAccount;

/**
 * What the two halves of one transfer share, the day, the currency and the amount, and which of
 * the two is meant: this one, or the one it looks for.
 */
const halfKey = (half: Entities.Transaction, other = false): string => {
  const income = half.income > 0n;
  return [
    half.date,
    income ? half.incomeInstrument : half.outcomeInstrument,
    income ? half.income : half.outcome,
    income !== other,
  ].join("|");
};

/** An imported half that may still find its other one. A hold or a purchase never does. */
const joinable = (transaction: Entities.Transaction): boolean =>
  oneSided(transaction) &&
  !transaction.deleted &&
  transaction.hold !== true &&
  transaction.mcc === null &&
  (transaction.source === fromBank || transaction.source === fromBankTransfer);

/** The income and the expense of one amount, as the one transfer they are. */
const joined = (
  stored: Entities.Transaction,
  other: Entities.Transaction,
  changed: number,
): Entities.Transaction => {
  const [income, outcome] = stored.income > 0n ? [stored, other] : [other, stored];
  return {
    ...stored,
    incomeAccount: income.incomeAccount,
    incomeInstrument: income.incomeInstrument,
    income: income.income,
    incomeBankID: income.incomeBankID,
    outcomeAccount: outcome.outcomeAccount,
    outcomeInstrument: outcome.outcomeInstrument,
    outcome: outcome.outcome,
    outcomeBankID: outcome.outcomeBankID,
    tag: null,
    merchant: null,
    payee: null,
    changed: Math.max(changed, stored.changed),
  };
};

interface Leg {
  readonly account: Entities.Account;
  /** Signed, the fee included. */
  readonly amount: Money.Money;
  readonly movement?: Movement;
}

/** `<account>\0<bank id>` of one side; "" when the side has no bank id. */
const bankKey = (account: string | null, bankId: string | Json.Num | null): string => {
  const id = bankId === null ? "" : Json.label(bankId);
  return account === null || id === "" ? "" : `${account}\0${id}`;
};

const looseKey = (transaction: Entities.Transaction): string =>
  [
    transaction.date,
    transaction.incomeAccount ?? "",
    transaction.outcomeAccount ?? "",
    transaction.income,
    transaction.outcome,
  ].join("|");

/** Finds the transaction an imported one repeats. */
class Known {
  /** Every version of a transaction this import read or made, by id. */
  readonly byId = new Map<string, Entities.Transaction>();
  /** By `bankKey`, the deleted included: a deletion is final. */
  private readonly byBank = new Map<string, string>();
  /** The live ones without a bank id, by date, accounts and amounts. */
  private readonly loose = new Map<string, Array<string>>();

  /** `repeatable`: one without a bank id may be matched by date and amounts. */
  add(transaction: Entities.Transaction, repeatable = true): void {
    this.byId.set(transaction.id, transaction);
    const keys = [
      bankKey(transaction.incomeAccount, transaction.incomeBankID),
      bankKey(transaction.outcomeAccount, transaction.outcomeBankID),
    ].filter((key) => key !== "");
    for (const key of keys) {
      this.byBank.set(key, transaction.id);
    }
    if (transaction.deleted || !repeatable) {
      return;
    }
    const loose = keys.length === 0 ? [looseKey(transaction)] : [];
    // A side of a transfer without a bank id is found by the statement that lists that side only.
    if (!oneSided(transaction)) {
      const { incomeAccount, incomeBankID, outcomeAccount, outcomeBankID } = transaction;
      if (bankKey(incomeAccount, incomeBankID) === "") {
        const side = { ...transaction, outcomeAccount: incomeAccount, outcome: 0n };
        loose.push(looseKey(side));
      }
      if (bankKey(outcomeAccount, outcomeBankID) === "") {
        loose.push(looseKey({ ...transaction, incomeAccount: outcomeAccount, income: 0n }));
      }
    }
    for (const key of loose) {
      this.loose.set(key, [...(this.loose.get(key) ?? []), transaction.id]);
    }
  }

  /**
   * The one with the same bank id on the same account. Else, as a careful fallback, a live one
   * without bank ids with the same date, accounts and amounts, each matched once, so two equal
   * operations of a day stay two.
   */
  find(transaction: Entities.Transaction): Entities.Transaction | undefined {
    for (const key of [
      bankKey(transaction.incomeAccount, transaction.incomeBankID),
      bankKey(transaction.outcomeAccount, transaction.outcomeBankID),
    ]) {
      const id = key === "" ? undefined : this.byBank.get(key);
      if (id !== undefined) {
        return this.byId.get(id);
      }
    }
    const id = this.loose.get(looseKey(transaction))?.shift();
    return id === undefined ? undefined : this.byId.get(id);
  }
}

const make = Effect.gen(function* () {
  const dictionary = yield* Dictionary.Dictionary;
  const documents = yield* Documents.Documents;
  const sync = yield* Sync.Sync;

  const push = Effect.fnUntraced(function* (space: number, writes: typeof Writes.Type) {
    if (writes.account.length === 0 && writes.transaction.length === 0) {
      return;
    }
    yield* sync.push(space, yield* Effect.orDie(encodeWrites(writes)));
  });

  const importOutput = Effect.fnUntraced(function* (
    space: number,
    company: number | null,
    output: Output,
  ) {
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const instruments = yield* dictionary.instrumentIds;
    const instrumentOf = (code: string | null | undefined) =>
      instruments.get((code ?? "").trim().toUpperCase());

    // ---- accounts ----

    const accounts = yield* Effect.forEach(
      yield* documents.ofKinds(space, ["account"]),
      ({ data }) => stored(decodeAccount, data),
    );
    /** The accounts of the statement by the plugin's id of them. */
    const byPluginId = new Map<string, Entities.Account>();
    /** What the bank says each of our accounts holds. */
    const balances = new Map<string, Money.Money>();
    const created: Array<Entities.Account> = [];
    let accountsMatched = 0;
    for (const sent of output.accounts) {
      const instrument = instrumentOf(sent.instrument);
      if (instrument === undefined) {
        return yield* new UnknownCurrency({ code: (sent.instrument ?? "").slice(0, 8) });
      }
      const syncIds = shortSyncIds(sent.syncIds);
      // An account, not the debt one, of the same currency that shares a syncID.
      let account = accounts.find(
        (candidate) =>
          candidate.type !== "debt" &&
          candidate.instrument === instrument &&
          (candidate.syncID ?? []).some((id) => syncIds.includes(id)),
      );
      if (account === undefined) {
        const type = accountType(sent.type ?? "");
        account = {
          ...Entities.newAccount,
          id: randomUUID(),
          user: space,
          changed: now,
          instrument,
          title: sent.title || sent.id || "",
          type,
          company,
          syncID: syncIds.length > 0 ? syncIds : null,
          archive: sent.archived ?? false,
          inBalance: true,
          savings: sent.savings ?? null,
          creditLimit: sent.creditLimit ?? null,
        };
        if (type === "loan" || type === "deposit") {
          const startDate = timeOf(sent.startDate);
          const { endDateOffset, endDateOffsetInterval } = sent;
          if (
            startDate === undefined ||
            Predicate.isNullish(endDateOffset) ||
            Predicate.isNullish(endDateOffsetInterval)
          ) {
            return yield* new IncompleteAccount({ type });
          }
          account = {
            ...account,
            startDate: localDate(startDate),
            endDateOffset,
            endDateOffsetInterval,
            capitalization: sent.capitalization ?? false,
            percent: sent.percent ?? 0,
            payoffStep: sent.payoffStep ?? 0,
            payoffInterval: sent.payoffInterval ?? null,
            startBalance: Money.abs(sent.startBalance ?? 0n),
          };
        }
        accounts.push(account);
        created.push(account);
      } else {
        accountsMatched++;
      }
      byPluginId.set(sent.id ?? "", account);
      if (
        Predicate.isNotNullish(sent.balance) &&
        account.type !== "loan" &&
        account.type !== "deposit"
      ) {
        balances.set(account.id, sent.balance);
      }
    }

    // ---- transactions ----

    /** The amount in the operation's own currency; left out when the currency is unknown. */
    const invoice = (movement: Movement | undefined) => {
      const instrument = instrumentOf(movement?.invoice?.instrument);
      const sum = movement?.invoice?.sum;
      return instrument === undefined || Predicate.isNullish(sum)
        ? undefined
        : { amount: Money.abs(sum), instrument };
    };

    /**
     * One movement on an account of the statement is an income or an expense, with the account on
     * both sides as ZenMoney stores it; two are a transfer. A counterparty given by data is not
     * an account here, so only our side is kept. Undefined for what cannot be said: no movement
     * of ours, an amount the bank did not give, a zero.
     */
    const convert = (sent: PluginTransaction): Entities.Transaction | undefined => {
      const date = timeOf(sent.date);
      if (date === undefined) {
        return undefined;
      }
      const legs: Array<Leg> = [];
      for (const movement of sent.movements ?? []) {
        const account = byPluginId.get(movement.account?.id ?? "");
        if (!movement.account?.id || account === undefined) {
          continue;
        }
        if (Predicate.isNullish(movement.sum)) {
          return undefined;
        }
        const amount = Money.sum([movement.sum, movement.fee ?? 0n]);
        if (Option.isNone(amount)) {
          return undefined;
        }
        legs.push({ account, amount: amount.value, movement });
      }
      const [first, second] = legs;
      let income: Leg | undefined;
      let outcome: Leg | undefined;
      if (legs.length === 1 && first !== undefined) {
        if (first.amount > 0n) {
          income = first;
        } else if (first.amount < 0n) {
          outcome = first;
        }
      } else if (legs.length === 2 && first !== undefined && second !== undefined) {
        if (first.amount < 0n && second.amount > 0n) {
          [outcome, income] = [first, second];
        } else if (second.amount < 0n && first.amount > 0n) {
          [outcome, income] = [second, first];
        }
      }
      const own = income ?? outcome;
      if (own === undefined) {
        return undefined;
      }
      const incomeSide: Leg = income ?? { account: own.account, amount: 0n };
      const outcomeSide: Leg = outcome ?? { account: own.account, amount: 0n };
      const opIncome = invoice(incomeSide.movement);
      const opOutcome = invoice(outcomeSide.movement);
      const payee = sent.merchant?.title ?? sent.merchant?.fullTitle ?? null;
      // A second movement on no account of ours is the bank saying where the money went or came
      // from; cash is not another account of a bank.
      const transfer = (sent.movements ?? []).some(
        ({ account }) =>
          !account?.id && Predicate.isNotNullish(account?.type) && account.type !== "cash",
      );
      return {
        ...Entities.newTransaction,
        source: transfer ? fromBankTransfer : fromBank,
        id: randomUUID(),
        user: space,
        date: localDate(date),
        changed: now,
        created: now,
        // The user has not seen it yet.
        viewed: false,
        hold: sent.hold ?? null,
        comment: sent.comment ?? null,
        incomeAccount: incomeSide.account.id,
        outcomeAccount: outcomeSide.account.id,
        incomeInstrument: incomeSide.account.instrument,
        outcomeInstrument: outcomeSide.account.instrument,
        income: Money.abs(incomeSide.amount),
        outcome: Money.abs(outcomeSide.amount),
        incomeBankID: incomeSide.movement?.id ?? null,
        outcomeBankID: outcomeSide.movement?.id ?? null,
        opIncome: opIncome?.amount ?? null,
        opIncomeInstrument: opIncome?.instrument ?? null,
        opOutcome: opOutcome?.amount ?? null,
        opOutcomeInstrument: opOutcome?.instrument ?? null,
        payee,
        originalPayee: payee,
        mcc: sent.merchant?.mcc ?? null,
        latitude: sent.merchant?.location?.latitude ?? null,
        longitude: sent.merchant?.location?.longitude ?? null,
      };
    };

    const known = new Known();
    for (const id of new Set([...byPluginId.values()].map((account) => account.id))) {
      for (const text of yield* documents.onAccount(space, "transaction", id)) {
        known.add(yield* stored(decodeTransaction, text));
      }
    }
    /** The imported halves already stored, on any account, by `halfKey`. */
    const halves = new Map<string, Array<Entities.Transaction>>();
    const offer = (half: Entities.Transaction) => {
      if (!joinable(half)) {
        return;
      }
      const key = halfKey(half);
      halves.set(key, [...(halves.get(key) ?? []), half]);
    };
    for (const { data } of yield* documents.ofKinds(space, ["transaction"])) {
      offer(yield* stored(decodeTransaction, data));
    }
    /** Takes the other half of a transfer, if one is waiting. */
    const otherHalf = (half: Entities.Transaction) => {
      if (!joinable(half)) {
        return undefined;
      }
      const waiting = halves.get(halfKey(half, true)) ?? [];
      const index = waiting.findIndex(
        (other) =>
          other.incomeAccount !== half.incomeAccount &&
          (half.source === fromBankTransfer || other.source === fromBankTransfer),
      );
      return index < 0 ? undefined : waiting.splice(index, 1)[0];
    };
    /** The ids of the transactions to write: new ones, joined ones and holds that settled. */
    const written = new Set<string>();
    const summary = { transactionsCreated: 0, transactionsUpdated: 0, duplicates: 0, skipped: 0 };
    for (const sent of output.transactions) {
      const transaction = convert(sent);
      if (transaction === undefined) {
        summary.skipped++;
        continue;
      }
      const old = known.find(transaction);
      const half = old === undefined ? otherHalf(transaction) : undefined;
      if (half !== undefined) {
        known.byId.set(half.id, joined(half, transaction, now));
        if (!written.has(half.id)) {
          summary.transactionsUpdated++;
        }
        written.add(half.id);
      } else if (old === undefined) {
        // Not matched by the rest of this statement: it lists two equal purchases because there
        // were two.
        known.add(transaction, false);
        written.add(transaction.id);
        summary.transactionsCreated++;
        offer(transaction);
      } else if (!old.deleted && old.hold === true && transaction.hold !== true) {
        // A hold that settled takes the bank's final date and amounts, and keeps everything
        // the user set.
        known.byId.set(old.id, {
          ...old,
          date: transaction.date,
          income: transaction.income,
          outcome: transaction.outcome,
          hold: transaction.hold,
          opIncome: transaction.opIncome,
          opOutcome: transaction.opOutcome,
          opIncomeInstrument: transaction.opIncomeInstrument,
          opOutcomeInstrument: transaction.opOutcomeInstrument,
          incomeBankID: transaction.incomeBankID,
          outcomeBankID: transaction.outcomeBankID,
        });
        if (!written.has(old.id)) {
          summary.transactionsUpdated++;
        }
        written.add(old.id);
      } else {
        summary.duplicates++;
        // One typed by hand takes the bank's id, so the bank's operation stays matched after the
        // user moves or deletes it.
        if (!old.deleted && old.incomeBankID === null && old.outcomeBankID === null) {
          const { incomeBankID, outcomeBankID } = transaction;
          if (incomeBankID !== null || outcomeBankID !== null) {
            const changed = Math.max(now, old.changed);
            known.byId.set(old.id, { ...old, incomeBankID, outcomeBankID, changed });
            written.add(old.id);
          }
        }
      }
    }
    yield* push(space, {
      account: created,
      transaction: [...written].flatMap((id) => known.byId.get(id) ?? []),
    });

    // ---- balances ----

    // An account that corrects its balance is made to hold what the bank says by moving its
    // start balance. ZenMoney may add a correction transaction instead. After the push above, so
    // it sees the balances that push derived.
    const corrected: Array<Entities.Account> = [];
    for (const [id, balance] of balances) {
      const text = yield* documents.get(space, "account", id);
      const account = text === undefined ? undefined : yield* stored(decodeAccount, text);
      if (account === undefined || !account.enableCorrection || account.balance === balance) {
        continue;
      }
      const startBalance = Money.sum([account.startBalance, balance, -account.balance]);
      if (Option.isSome(startBalance)) {
        corrected.push({ ...account, startBalance: startBalance.value });
      }
    }
    yield* push(space, { account: corrected, transaction: [] });

    return { accountsCreated: created.length, accountsMatched, ...summary };
  });

  return Statements.of({
    importOutput: Effect.fn("Statements.importOutput")((space, company, output) =>
      documents.transaction(importOutput(space, company, output)),
    ),
  });
});

export const layer = Layer.effect(Statements, make);
