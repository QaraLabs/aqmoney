import { balanceHistory } from "@aqmoney/core/lib/ledger.ts";
import {
  convertAtRate,
  negate,
  subtractMoney,
  sumMoney,
  transactionLegs,
} from "@aqmoney/core/lib/money.ts";
import type { InstrumentId, Money } from "@aqmoney/core/lib/money.ts";
import { monthOf } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { convertAt, noteOf, quoteAt, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { RateNote, RateQuote, Valued } from "@aqmoney/core/lib/rates.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { BUCKET, classify, savingsDates, savingsWaterfall, writeOffs } from "./savings.ts";
import type { SavingsInput } from "./savings.ts";
import type { WaterfallKind } from "./view.ts";

// What the waterfall's buckets are made of, for the sheet a bar opens (DESIGN.md, Net worth 3).
//
// Exchange-rate change is the waterfall's residual: closing value − opening value − every other bucket. Here it is
// taken apart. Each savings account is a holding whose value moves for two reasons: money moving on it, and its
// currency's price moving. With B₀ the native balance at the opening, r₀ and r₁ the rates at the opening and the
// closing, and each flow f (any transaction on the account, internal transfers included) of native qf counted at
// vf in the display currency on its own date, the account's revaluation is
//
//   B₁·r₁ − B₀·r₀ − Σ vf  =  B₀·(r₁ − r₀)            on what was held all period
//                          + Σ (qf·r₁ − vf)            on money added or removed, from its own date to the end
//
// since B₁ = B₀ + Σ qf. This is the standard holding-plus-flows split of a currency effect. Each product is rounded
// once to whole units, as every value on the screen is, so the two sides can differ by a few units: that remainder
// is kept apart as `rounding`, never spread into a figure. A transfer between two savings accounts is a flow out of
// one and into the other, each leg at the market rate of its day; it is in no other bucket, so the difference of its
// two legs (the conversion's spread against the market) is its own part of the residual. So, exactly in units:
//
//   exchange-rate bucket = Σ currencies (held + flows) + Σ transfer spreads + rounding
//
// Accounts in the display currency contribute nothing: their rate is 1.

/** One savings account's share of its currency's effect. */
export interface FxAccount {
  readonly account: Account;
  /** Native balance at the opening and at the closing. */
  readonly opening: Money;
  readonly closing: Money;
  /** Opening balance × the rate change. */
  readonly held: Money;
  /** Every flow on the account revalued from its own date's value to the closing rate. */
  readonly flows: Money;
  /** held + flows. */
  readonly effect: Money;
}

/**
 * One day of a currency's holdings in the display currency. `paid` is the opening balance at the opening rate plus
 * every flow at its own day's value: what the money cost. `worth` is the balance at that day's rate. The gap between
 * them is the effect accrued so far; at the closing it is the currency's effect, but for rounding.
 */
export interface FxPoint {
  readonly date: string;
  readonly paid: Money;
  readonly worth: Money;
}

export interface FxCurrency {
  readonly instrument: InstrumentId;
  /** Native, summed over the currency's accounts. */
  readonly opening: Money;
  readonly closing: Money;
  /** The rate at the opening and at the closing, with its date and source. */
  readonly start: RateQuote;
  readonly end: RateQuote;
  /** end / start − 1: 0.025 for a currency that rose 2.5% against the display currency. */
  readonly rateChange: number;
  readonly held: Money;
  readonly flows: Money;
  /** held + flows. */
  readonly effect: Money;
  /** Largest effect first. */
  readonly accounts: ReadonlyArray<FxAccount>;
  /** Paid and worth from the opening to the closing: the chart's sampled days and every day money moved. */
  readonly points: ReadonlyArray<FxPoint>;
  /** Some figure here used today's rate because no historical rate was published: it is approximate. */
  readonly currentRate: boolean;
}

/** A transfer between two savings accounts, and the spread it left against the market rate of its day. */
export interface FxTransfer {
  readonly transaction: Transaction;
  /** Both legs, positive, native. */
  readonly sent: Money;
  readonly received: Money;
  /** Each leg at the market rate of the transfer's day. */
  readonly sentValue: Valued;
  readonly receivedValue: Valued;
  /** receivedValue − sentValue. */
  readonly spread: Money;
}

export interface ExchangeExplanation {
  /** The waterfall's exchange-rate bucket. */
  readonly total: Money;
  readonly openingDate: string;
  readonly closingDate: string;
  /** Every currency other than the display one that was held or moved, largest effect first. */
  readonly currencies: ReadonlyArray<FxCurrency>;
  /** Transfers between savings accounts that left a spread, or crossed currencies; oldest first. */
  readonly transfers: ReadonlyArray<FxTransfer>;
  readonly transfersTotal: Money;
  /** total − Σ currency effects − transfersTotal: what rounding each value once leaves; normally zero or a few units. */
  readonly rounding: Money;
  readonly rates: RateNote;
}

interface Flow {
  readonly date: string;
  readonly native: Money;
  readonly value: Valued;
}

const asUsed = (q: RateQuote) => ({ rateDate: q.rateDate, rateSource: q.source });

export function explainExchange(input: SavingsInput): ExchangeExplanation {
  const { rates } = input;
  const base = rates.base;
  const zero: Money = { units: 0, instrument: base };
  const accounts = input.accounts.filter((a) => input.savingsIds.has(a.id));
  const openingDate = shiftDate(input.period.from, -1);
  const closingDate = shiftDate(input.period.to, -1);
  const { entries, internal } = classify(input);
  const archived = writeOffs(input);
  // the chart's days, and every day money moved, so `paid` steps on the day it changes
  const dates = [
    ...new Set([
      ...savingsDates(input.period),
      ...entries.map((e) => e.transaction.date),
      ...archived.map((w) => w.date),
      ...[...internal].map((t) => t.date),
    ]),
  ]
    .filter((d) => d >= openingDate && d <= closingDate)
    .sort();
  const history = balanceHistory(accounts, input.transactions, dates);
  const bucket = savingsWaterfall(input).buckets.find((b) => b.kind === "exchange-rate");
  const total = bucket?.value ?? zero;

  const flows = new Map<string, Array<Flow>>();
  const addFlow = (account: string, flow: Flow) =>
    flows.set(account, [...(flows.get(account) ?? []), flow]);
  for (const e of entries) {
    addFlow(e.account, { date: e.transaction.date, native: e.source, value: e });
  }
  // a write-off is money leaving the account on its day, as a withdrawal would
  for (const w of archived) {
    addFlow(w.account.id, { date: w.date, native: w.source, value: w });
  }

  const transfers: Array<FxTransfer> = [];
  for (const t of [...internal].sort((a, b) => a.date.localeCompare(b.date))) {
    const legs = transactionLegs(t);
    const sentValue = convertAt(legs.outcome, t.date, rates);
    const receivedValue = convertAt(legs.income, t.date, rates);
    // the leg leaving an account counts negative there; rounding is symmetric, so it is the sent value negated
    addFlow(t.outcomeAccount ?? "", {
      date: t.date,
      native: negate(legs.outcome),
      value: { ...sentValue, money: negate(sentValue.money), source: negate(legs.outcome) },
    });
    addFlow(t.incomeAccount ?? "", { date: t.date, native: legs.income, value: receivedValue });
    const spread = subtractMoney(receivedValue.money, sentValue.money);
    if (spread.units !== 0 || t.incomeInstrument !== t.outcomeInstrument) {
      transfers.push({
        transaction: t,
        sent: legs.outcome,
        received: legs.income,
        sentValue,
        receivedValue,
        spread,
      });
    }
  }

  const byCurrency = new Map<
    InstrumentId,
    Array<{ account: FxAccount; paid: Array<Money>; worth: Array<Money> }>
  >();
  const used: Array<Pick<Valued, "rateDate" | "rateSource">> = [];
  for (const a of accounts) {
    if (a.instrument === base) {
      continue;
    }
    const balances = history.get(a.id) ?? [];
    const own = flows.get(a.id) ?? [];
    if (own.length === 0 && balances.every((b) => b.units === 0)) {
      continue;
    }
    const quotes = dates.map((d) => quoteAt(rates, a.instrument, d));
    const valueAt = (k: number) =>
      convertAtRate(
        balances[k] ?? { units: 0, instrument: a.instrument },
        base,
        quotes[k]?.rate ?? 1,
      );
    const last = dates.length - 1;
    const endRate = quotes[last]?.rate ?? 1;
    const opening = balances[0] ?? { units: 0, instrument: a.instrument };
    const held = subtractMoney(convertAtRate(opening, base, endRate), valueAt(0));
    const flowEffect = sumMoney(
      base,
      own.map((f) => subtractMoney(convertAtRate(f.native, base, endRate), f.value.money)),
    );
    const worth = dates.map((_, k) => valueAt(k));
    // flows are dated after the opening day: the opening balance already holds that day's
    const paid = dates.map((d) =>
      sumMoney(base, [valueAt(0), ...own.filter((f) => f.date <= d).map((f) => f.value.money)]),
    );
    used.push(...own.map((f) => f.value), ...quotes.map(asUsed));
    const list = byCurrency.get(a.instrument) ?? [];
    list.push({
      account: {
        account: a,
        opening,
        closing: balances[last] ?? opening,
        held,
        flows: flowEffect,
        effect: sumMoney(base, [held, flowEffect]),
      },
      paid,
      worth,
    });
    byCurrency.set(a.instrument, list);
  }

  const currencies = [...byCurrency].map(([instrument, list]): FxCurrency => {
    const start = quoteAt(rates, instrument, openingDate);
    const end = quoteAt(rates, instrument, closingDate);
    const sum = (pick: (a: FxAccount) => Money) =>
      sumMoney(
        base,
        list.map((x) => pick(x.account)),
      );
    const native = (pick: (a: FxAccount) => Money) =>
      sumMoney(
        instrument,
        list.map((x) => pick(x.account)),
      );
    const ids = new Set(list.map((x) => x.account.account.id));
    const currentRate =
      dates.some((d) => quoteAt(rates, instrument, d).source === "current") ||
      [...ids].some((id) => (flows.get(id) ?? []).some((f) => f.value.rateSource === "current"));
    return {
      instrument,
      opening: native((a) => a.opening),
      closing: native((a) => a.closing),
      start,
      end,
      rateChange: end.rate / start.rate - 1,
      held: sum((a) => a.held),
      flows: sum((a) => a.flows),
      effect: sum((a) => a.effect),
      accounts: list
        .map((x) => x.account)
        .sort((a, b) => Math.abs(b.effect.units) - Math.abs(a.effect.units)),
      points: dates.map((date, k) => ({
        date,
        paid: sumMoney(
          base,
          list.map((x) => x.paid[k] ?? zero),
        ),
        worth: sumMoney(
          base,
          list.map((x) => x.worth[k] ?? zero),
        ),
      })),
      currentRate,
    };
  });
  currencies.sort((a, b) => Math.abs(b.effect.units) - Math.abs(a.effect.units));

  const transfersTotal = sumMoney(
    base,
    transfers.map((t) => t.spread),
  );
  const explained = sumMoney(base, [...currencies.map((c) => c.effect), transfersTotal]);
  for (const t of transfers) {
    used.push(t.sentValue, t.receivedValue);
  }
  return {
    total,
    openingDate,
    closingDate,
    currencies,
    transfers,
    transfersTotal,
    rounding: subtractMoney(total, explained),
    rates: noteOf(used),
  };
}

// ---- the other buckets ----

export interface BucketMonth {
  readonly month: Month;
  /** Signed, in the display currency. */
  readonly total: Money;
  /** Newest first. */
  readonly transactionIds: ReadonlyArray<string>;
}

/** A bucket's transactions by month, newest month first, each with its subtotal. */
export function bucketMonths(input: SavingsInput, kind: WaterfallKind): Array<BucketMonth> {
  const months = new Map<Month, { money: Array<Money>; ids: Array<string> }>();
  const items = classify(input)
    .entries.filter((e) => BUCKET[e.flow] === kind)
    .sort(
      (a, b) =>
        b.transaction.date.localeCompare(a.transaction.date) ||
        b.transaction.id.localeCompare(a.transaction.id),
    );
  for (const e of items) {
    const month = monthOf(e.transaction.date);
    const group = months.get(month) ?? { money: [], ids: [] };
    group.money.push(e.money);
    group.ids.push(e.transaction.id);
    months.set(month, group);
  }
  return [...months].map(([month, g]) => ({
    month,
    total: sumMoney(input.rates.base, g.money),
    transactionIds: g.ids,
  }));
}
