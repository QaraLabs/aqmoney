import {
  balanceHistory,
  categoryOf,
  firstDatedDay,
  isSavingsAccount,
  lastUse,
} from "#/lib/ledger.ts";
import {
  change,
  negate,
  ratio,
  subtractMoney,
  sumMoney,
  toUnits,
  transactionLegs,
} from "#/lib/money.ts";
import type { InstrumentId, Money } from "#/lib/money.ts";
import { convertAt, convertLeg, NO_RATES, noteOf, sampleDates, shiftDate } from "#/lib/rates.ts";
import type { RateNote, RateSource, RateTable, Valued } from "#/lib/rates.ts";
import type { TransactionFilters, TypeValue } from "#/lib/transaction-filters.ts";
import type { Lookups } from "#/lib/transaction-query.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { WATERFALL_KINDS } from "./view.ts";
import type { WaterfallKind } from "./view.ts";

// The Net worth screen's numbers (DESIGN.md, Net worth): how much is saved, where it came from and where it went, all
// in one display currency at historical daily rates. The display currency is the rate table's base.
//
// Each transaction that touches the savings set S falls in one bucket (docs: Savings decomposition):
//
// | Shape                                          | Bucket                                             |
// | ---------------------------------------------- | -------------------------------------------------- |
// | income account in S, outcome account not      | contribution                                       |
// | outcome account in S, income account not      | withdrawal                                         |
// | both in S, different accounts                 | internal: no bucket; a currency spread is FX change |
// | one account in S, income only                 | interest (see `isInterest`), else other income     |
// | one account in S, outcome only                | direct expense                                     |
//
// Lending from or repaying into savings has the same shape as a transfer and is bucketed by the same rule.
// Each amount is valued on its own date. A cross-currency transfer with one leg in the display currency is valued by
// that leg (the rate the transfer implies), not the market rate. Exchange-rate change is the residual: closing value
// minus opening value minus every other bucket, so the waterfall adds up exactly in integer units.

/** Inclusive `from`, exclusive `to` ('YYYY-MM-DD'), as `monthRange` gives. */
export interface Period {
  readonly from: string;
  readonly to: string;
}

export interface SavingsInput {
  /** Every account, archived too; service accounts left out. */
  readonly accounts: ReadonlyArray<Account>;
  readonly transactions: ReadonlyArray<Transaction>;
  /** The savings set: `savingsAccountIds`, or the user's own choice on this device. */
  readonly savingsIds: ReadonlySet<string>;
  /** Categories that mark income as interest: `interestTagIds`, or the user's own choice. */
  readonly interestTags: ReadonlySet<string>;
  readonly period: Period;
  /** Daily rates in the display currency, covering the period and its opening day. */
  readonly rates: RateTable;
}

/** A saved selection can predate a deposit being set aside, even on another device. */
export function canSelectForSavings(account: Account): boolean {
  return account.type !== "debt" && accountGroup(account) !== "reserves";
}

export function savingsAccountIds(
  accounts: Iterable<Account>,
  chosen: ReadonlyArray<string> | null = null,
): Set<string> {
  const selected = chosen === null ? null : new Set(chosen);
  const ids = new Set<string>();
  for (const a of accounts) {
    if (selected ? selected.has(a.id) && canSelectForSavings(a) : isSavingsAccount(a)) {
      ids.add(a.id);
    }
  }
  return ids;
}

const INTEREST_TITLE = /interest|процент|%/i;

/**
 * Categories whose title says interest ('Interest', 'Проценты', 'Проценты по вкладу', '% on deposit') and their
 * subcategories. ZenMoney has no interest flag on a category, so the title is the only hint; the UI may let the user
 * pick others.
 */
export function interestTagIds(tags: Iterable<Tag>): Set<string> {
  const list = [...tags];
  const top = new Set(list.flatMap((t) => (INTEREST_TITLE.test(t.title) ? [t.id] : [])));
  return new Set(
    list.flatMap((t) => (top.has(t.id) || (t.parent !== null && top.has(t.parent)) ? [t.id] : [])),
  );
}

/**
 * Interest: income on one savings account that is a deposit with a positive rate (anything a deposit earns is its
 * interest), or whose category is one of `interestTags`. Any other income there is "other income".
 */
export function isInterest(
  t: Transaction,
  account: Account | undefined,
  interestTags: ReadonlySet<string>,
): boolean {
  if (account?.type === "deposit" && (account.percent ?? 0) > 0) {
    return true;
  }
  const category = t.tag?.[0];
  return category !== undefined && interestTags.has(category);
}

export type SavingsFlow =
  | "contribution"
  | "withdrawal"
  | "internal"
  | "interest"
  | "other-income"
  | "expense";

/** The bucket of one transaction, or null when it does not touch the savings set (or is deleted). */
export function savingsFlowOf(
  t: Transaction,
  savingsIds: ReadonlySet<string>,
  accountsById: ReadonlyMap<string, Account>,
  interestTags: ReadonlySet<string>,
): SavingsFlow | null {
  if (t.deleted) {
    return null;
  }
  const into = t.incomeAccount !== null && savingsIds.has(t.incomeAccount);
  const outOf = t.outcomeAccount !== null && savingsIds.has(t.outcomeAccount);
  if (!into && !outOf) {
    return null;
  }
  if (t.incomeAccount === t.outcomeAccount) {
    if (t.income > t.outcome) {
      return isInterest(t, accountsById.get(t.incomeAccount ?? ""), interestTags)
        ? "interest"
        : "other-income";
    }
    return "expense";
  }
  if (into && outOf) {
    return "internal";
  }
  return into ? "contribution" : "withdrawal";
}

/** A transaction's effect on the savings set in the display currency, signed: positive adds to savings. */
export interface SavingsEntry extends Valued {
  readonly transaction: Transaction;
  readonly flow: Exclude<SavingsFlow, "internal">;
  /** The savings account the money moved on. */
  readonly account: string;
  /** For a contribution or withdrawal: the account on the other side. */
  readonly otherAccount: string | null;
  /** The leg on the other side, positive; null for income and expenses. */
  readonly counter: Money | null;
}

function entryOf(t: Transaction, flow: SavingsEntry["flow"], rates: RateTable): SavingsEntry {
  const legs = transactionLegs(t);
  const intoSavings = flow === "contribution" || flow === "interest" || flow === "other-income";
  const native = intoSavings ? legs.income : negate(legs.outcome);
  const account = (intoSavings ? t.incomeAccount : t.outcomeAccount) ?? "";
  const transfer = flow === "contribution" || flow === "withdrawal";
  const counter = transfer ? (intoSavings ? legs.outcome : legs.income) : null;
  const base = { transaction: t, flow, account, counter };
  const other = transfer ? ((intoSavings ? t.outcomeAccount : t.incomeAccount) ?? null) : null;
  return {
    ...base,
    otherAccount: other,
    ...(counter === null
      ? convertAt(native, t.date, rates)
      : convertLeg(native, counter, t.date, rates)),
  };
}

const inPeriod = (t: Transaction, period: Period) => t.date >= period.from && t.date < period.to;

/** Every live transaction of the period that touches the set, valued; internal transfers apart. */
export function classify(input: SavingsInput) {
  const accountsById = new Map(input.accounts.map((a) => [a.id, a]));
  const entries: Array<SavingsEntry> = [];
  const internal: Array<Transaction> = [];
  for (const t of input.transactions) {
    if (!inPeriod(t, input.period)) {
      continue;
    }
    const flow = savingsFlowOf(t, input.savingsIds, accountsById, input.interestTags);
    if (flow === null) {
      continue;
    }
    if (flow === "internal") {
      internal.push(t);
    } else {
      entries.push(entryOf(t, flow, input.rates));
    }
  }
  entries.sort((a, b) => a.transaction.date.localeCompare(b.transaction.date));
  return { entries, internal };
}

/**
 * An archived savings account that still showed a balance after its last transaction. `balanceHistory` counts it as
 * zero from the next day, so that balance leaves savings on that day with no transaction behind it. The waterfall
 * shows it as a step of its own, so it is not taken for an exchange-rate change.
 */
export interface SavingsWriteOff extends Valued {
  readonly account: Account;
  /** The day of its last transaction. */
  readonly lastUsed: string;
  /** The day after: the first day it counts as zero. */
  readonly date: string;
}

/** The write-offs of the period, oldest first, each valued on its own date; negative, as money leaving savings. */
export function writeOffs(input: SavingsInput): Array<SavingsWriteOff> {
  const archived = input.accounts.filter(
    (a) => a.archive && a.balance !== 0 && input.savingsIds.has(a.id),
  );
  const last = lastUse(archived, input.transactions);
  return archived
    .flatMap((account): Array<SavingsWriteOff> => {
      const lastUsed = last.get(account.id);
      // with no transaction at all it never counted, so nothing leaves
      if (!lastUsed) {
        return [];
      }
      const date = shiftDate(lastUsed, 1);
      if (date < input.period.from || date >= input.period.to) {
        return [];
      }
      const balance: Money = { units: -toUnits(account.balance), instrument: account.instrument };
      return [{ account, lastUsed, date, ...convertAt(balance, date, input.rates) }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ---- sampling ----

/**
 * The dates the period is drawn on: from the day before `from` (the opening balance) to the day before `to` (the
 * closing balance), sampled by `sampleDates`.
 */
export const savingsDates = (period: Period): Array<string> =>
  sampleDates(shiftDate(period.from, -1), shiftDate(period.to, -1));

/**
 * The first day anything touched the set: where All starts (`resolvePeriod`); null when nothing did. Opening
 * amounts entered as undated rows (`UNDATED`) are in the opening balance, not on a day of their own.
 */
export function firstSavingsDate(
  transactions: ReadonlyArray<Transaction>,
  savingsIds: ReadonlySet<string>,
): string | null {
  return firstDatedDay(
    transactions,
    (t) => savingsIds.has(t.incomeAccount ?? "") || savingsIds.has(t.outcomeAccount ?? ""),
  );
}

// ---- series ----

export interface SavingsPoint {
  /** The balances are at the end of this day. */
  readonly date: string;
  readonly total: Money;
  /** Converted value per savings account. */
  readonly byAccount: ReadonlyMap<string, Money>;
  /** Native balance per savings account. */
  readonly native: ReadonlyMap<string, Money>;
  /** Converted value per currency: the accounts held in it, summed. */
  readonly byCurrency: ReadonlyMap<InstrumentId, Money>;
  /**
   * The dashed line: the opening value plus everything put in minus everything taken out up to this day
   * (contributions, other income, withdrawals, direct expenses, write-offs), each at its own date's value. `total - contributed`
   * is growth nobody deposited: interest and exchange-rate change.
   */
  readonly contributed: Money;
  readonly rates: RateNote;
}

export interface SavingsSeries {
  /** The display currency. */
  readonly currency: InstrumentId;
  /** The savings accounts, largest closing value first. */
  readonly accounts: ReadonlyArray<Account>;
  /** Currencies held, largest closing value first. */
  readonly currencies: ReadonlyArray<InstrumentId>;
  /** One point per sampled date; the first is the opening balance, the last the closing one. */
  readonly points: ReadonlyArray<SavingsPoint>;
}

function valueAt(
  accounts: ReadonlyArray<Account>,
  history: ReadonlyMap<string, ReadonlyArray<Money>>,
  index: number,
  date: string,
  rates: RateTable,
) {
  const byAccount = new Map<string, Money>();
  const native = new Map<string, Money>();
  const byCurrency = new Map<InstrumentId, Money>();
  const used: Array<Valued> = [];
  for (const a of accounts) {
    const balance = history.get(a.id)?.[index] ?? { units: 0, instrument: a.instrument };
    const valued = convertAt(balance, date, rates);
    if (balance.units !== 0) {
      used.push(valued);
    }
    native.set(a.id, balance);
    byAccount.set(a.id, valued.money);
    const sum = byCurrency.get(a.instrument)?.units ?? 0;
    byCurrency.set(a.instrument, { units: sum + valued.money.units, instrument: rates.base });
  }
  const total = sumMoney(rates.base, byAccount.values());
  return { byAccount, native, byCurrency, total, rates: noteOf(used) };
}

export function savingsSeries(input: SavingsInput): SavingsSeries {
  const { rates } = input;
  const accounts = input.accounts.filter((a) => input.savingsIds.has(a.id));
  const dates = savingsDates(input.period);
  const history = balanceHistory(accounts, input.transactions, dates);
  const { entries } = classify(input);
  const deposits = [
    ...entries.flatMap((e) =>
      e.flow !== "interest" ? [{ date: e.transaction.date, units: e.money.units }] : [],
    ),
    ...writeOffs(input).map((w) => ({ date: w.date, units: w.money.units })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  let next = 0;
  let contributed = 0;
  const points = dates.map((date, i): SavingsPoint => {
    const value = valueAt(accounts, history, i, date, rates);
    if (i === 0) {
      contributed = value.total.units;
    }
    for (; next < deposits.length && (deposits[next]?.date ?? "") <= date; next++) {
      contributed += deposits[next]?.units ?? 0;
    }
    return { date, ...value, contributed: { units: contributed, instrument: rates.base } };
  });

  const closing = points.at(-1);
  const closingOf = (id: string) => closing?.byAccount.get(id)?.units ?? 0;
  const currencyTotal = (c: InstrumentId) => closing?.byCurrency.get(c)?.units ?? 0;
  return {
    currency: rates.base,
    accounts: [...accounts].sort(
      (a, b) => closingOf(b.id) - closingOf(a.id) || a.title.localeCompare(b.title),
    ),
    currencies: [...new Set(accounts.map((a) => a.instrument))].sort(
      (a, b) => currencyTotal(b) - currencyTotal(a),
    ),
    points,
  };
}

// ---- headline and accounts ----

export interface SavingsHeadline {
  readonly total: Money;
  /** Closing minus opening value. */
  readonly change: Money;
  /** Relative change for the delta pill; null when the period opened at zero. */
  readonly changeRatio: number | null;
  readonly rates: RateNote;
}

export function savingsHeadline(series: SavingsSeries): SavingsHeadline {
  const zero = { units: 0, instrument: series.currency };
  const opening = series.points[0]?.total ?? zero;
  const closing = series.points.at(-1)?.total ?? zero;
  return {
    total: closing,
    change: subtractMoney(closing, opening),
    changeRatio: change(closing, opening),
    rates: series.points.at(-1)?.rates ?? NO_RATES,
  };
}

export interface SavingsAccountRow {
  readonly account: Account;
  /** At the end of the period. */
  readonly native: Money;
  readonly value: Money;
  /** Of the total savings value; null when the total is zero. */
  readonly share: number | null;
  /** Converted value change over the period, exchange-rate change included. */
  readonly change: Money;
  readonly rates: RateNote;
}

/**
 * One row per savings account, largest value first. An account that held nothing during the whole period (an
 * emptied, archived deposit) is left out.
 */
export function savingsAccounts(series: SavingsSeries, rates: RateTable): Array<SavingsAccountRow> {
  const first = series.points[0];
  const last = series.points.at(-1);
  if (!first || !last) {
    return [];
  }
  return series.accounts.flatMap((account) => {
    const held = series.points.map((p) => p.native.get(account.id));
    if (held.every((n) => !n?.units)) {
      return [];
    }
    const none = { units: 0, instrument: series.currency };
    const value = last.byAccount.get(account.id) ?? none;
    const opening = first.byAccount.get(account.id) ?? none;
    const native = held.at(-1) ?? { units: 0, instrument: account.instrument };
    return [
      {
        account,
        native,
        value,
        share: ratio(value, last.total),
        change: subtractMoney(value, opening),
        rates: noteOf([convertAt(native, last.date, rates)]),
      },
    ];
  });
}

// ---- waterfall ----

export interface WaterfallBucket {
  readonly kind: WaterfallKind;
  /** Signed effect on savings: withdrawals and expenses are negative. */
  readonly value: Money;
  /**
   * The transactions behind the bar, oldest first. For exchange-rate change: the internal transfers between savings
   * accounts in different currencies, whose spread lands here; the rest of that bar is market movement.
   */
  readonly transactionIds: ReadonlyArray<string>;
  readonly rates: RateNote;
}

export interface SavingsWaterfall {
  readonly opening: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  readonly closing: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  /** Every kind of WATERFALL_KINDS, in that order, zero ones too. opening + Σ value = closing, exactly. */
  readonly buckets: ReadonlyArray<WaterfallBucket>;
  /** Transfers between two savings accounts: no bucket of their own. */
  readonly internalIds: ReadonlyArray<string>;
}

/** The waterfall bar each kind of entry counts in. */
export const BUCKET: Record<SavingsEntry["flow"], WaterfallKind> = {
  contribution: "contributions",
  withdrawal: "withdrawals",
  interest: "interest",
  expense: "expenses",
  "other-income": "other-income",
};

export function savingsWaterfall(input: SavingsInput): SavingsWaterfall {
  const { rates } = input;
  const accounts = input.accounts.filter((a) => input.savingsIds.has(a.id));
  const openingDate = shiftDate(input.period.from, -1);
  const closingDate = shiftDate(input.period.to, -1);
  const history = balanceHistory(accounts, input.transactions, [openingDate, closingDate]);
  const opening = valueAt(accounts, history, 0, openingDate, rates);
  const closing = valueAt(accounts, history, 1, closingDate, rates);
  const { entries, internal } = classify(input);

  const archived = writeOffs(input);
  const moved = WATERFALL_KINDS.filter((k) => k !== "exchange-rate" && k !== "archived").map(
    (kind) => {
      const items = entries.filter((e) => BUCKET[e.flow] === kind);
      return {
        kind,
        value: sumMoney(
          rates.base,
          items.map((e) => e.money),
        ),
        transactionIds: items.map((e) => e.transaction.id),
        rates: noteOf(items),
      };
    },
  );
  const written: WaterfallBucket = {
    kind: "archived",
    value: sumMoney(
      rates.base,
      archived.map((w) => w.money),
    ),
    transactionIds: [],
    rates: noteOf(archived),
  };
  const buckets = [...moved, written];
  const explained = sumMoney(rates.base, [opening.total, ...buckets.map((b) => b.value)]);
  const exchange: WaterfallBucket = {
    kind: "exchange-rate",
    value: subtractMoney(closing.total, explained),
    transactionIds: internal
      .filter((t) => t.incomeInstrument !== t.outcomeInstrument)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => t.id),
    rates: noteOf([opening.rates, closing.rates]),
  };
  return {
    opening: { value: opening.total, date: openingDate, rates: opening.rates },
    closing: { value: closing.total, date: closingDate, rates: closing.rates },
    buckets: [...buckets, exchange],
    internalIds: internal.map((t) => t.id),
  };
}

// ---- movements ----

export interface SavingsMovement {
  readonly id: string;
  readonly date: string;
  readonly kind: "contribution" | "withdrawal";
  readonly savingsAccount: string;
  readonly otherAccount: string | null;
  /** What arrived in or left the savings account, positive, in its currency. */
  readonly native: Money;
  /** The other leg, positive, in the other account's currency. */
  readonly counter: Money | null;
  /** `native` in the display currency, positive. */
  readonly value: Money;
  readonly rate: number;
  readonly rateDate: string | null;
  readonly rateSource: RateSource;
}

/** Every transfer into or out of the set in the period, newest first. Moves inside the set are not movements. */
export function savingsMovements(input: SavingsInput): Array<SavingsMovement> {
  return classify(input)
    .entries.filter(
      (e): e is SavingsEntry & { flow: "contribution" | "withdrawal" } =>
        e.flow === "contribution" || e.flow === "withdrawal",
    )
    .map((e) => ({
      id: e.transaction.id,
      date: e.transaction.date,
      kind: e.flow,
      savingsAccount: e.account,
      otherAccount: e.otherAccount,
      native: { units: Math.abs(e.source.units), instrument: e.source.instrument },
      counter: e.counter,
      value: { units: Math.abs(e.money.units), instrument: e.money.instrument },
      rate: e.rate,
      rateDate: e.rateDate,
      rateSource: e.rateSource,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

// ---- links to the transaction list ----

/**
 * The search type of each bucket's transactions; a move between two savings accounts is a transfer too. Write-offs
 * have no transactions to search for.
 */
export const BUCKET_TYPE: Record<Exclude<WaterfallKind, "archived">, TypeValue> = {
  contributions: "transfer",
  withdrawals: "transfer",
  interest: "income",
  "other-income": "income",
  expenses: "expense",
  "exchange-rate": "transfer",
};

/**
 * The Transactions filters for a list of savings transactions, so a row opened from it lands on the
 * Transactions page with the list narrowed to the same kind: the type, the categories when every row has one,
 * and the savings accounts the rows move money on. Each filter allows any of its values and every filter must
 * hold, so the page shows the list's rows of that month, with the account's other rows of the same type and
 * category; transfers are not told apart by direction.
 */
export function savingsFilters(
  type: TypeValue,
  transactions: ReadonlyArray<Transaction>,
  savingsIds: ReadonlySet<string>,
  lookups: Pick<Lookups, "accountsById" | "tagsById">,
): TransactionFilters {
  const categories = transactions.map((t) => categoryOf(t, lookups.tagsById)?.id);
  const named = categories.filter((id) => id !== undefined);
  const accounts = transactions.flatMap((t) =>
    [t.incomeAccount, t.outcomeAccount].flatMap((id) =>
      id !== null && savingsIds.has(id) && lookups.accountsById.has(id) ? [id] : [],
    ),
  );
  // a transfer's category says nothing of the move; a row without one would drop out of the list
  const byCategory = type !== "transfer" && named.length === categories.length ? named : [];
  return {
    types: [type],
    categories: byCategory.length ? [...new Set(byCategory)] : undefined,
    accounts: accounts.length ? [...new Set(accounts)] : undefined,
  };
}
