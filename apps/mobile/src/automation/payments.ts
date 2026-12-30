import { z } from "zod/mini";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { movementOf } from "@aqmoney/core/lib/ledger.ts";
import { foldPayee } from "@aqmoney/core/lib/merchant-usage.ts";
import { amountInputText, parseAmount, toUnits } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId, Money } from "@aqmoney/core/lib/money.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { buildTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { newValues, payeeValue } from "@aqmoney/core/transaction-editor/draft.ts";
import type { EditorValues } from "@aqmoney/core/transaction-editor/draft.ts";
import { suggestCategories } from "@aqmoney/core/transaction-editor/suggest.ts";

// What becomes of a payment Shortcuts handed over (shortcuts/PaymentsModule.swift): recorded when it is plain, left
// to the reader when it may be a duplicate or does not say enough. A payment's id is its transaction's, so recording
// one twice changes nothing.

/** What shortcuts/Payment.swift writes. */
export const paymentPayload = z.object({
  source: z.enum(["wallet", "bank"]),
  kind: z.enum(["expense", "refund", "transfer"]),
  /** As the bank or Wallet wrote it; empty when it could not be read. */
  amount: z.string(),
  /** An ISO code or a symbol; empty when none was given. */
  currency: z.string(),
  merchant: z.string(),
  date: z.string().check(z.regex(/^\d{4}-\d\d-\d\d$/)),
  created: z.int(),
});

/** `recorded` ones are still compared with what the bank brings later; `settled` ones the reader has decided on. */
export const paymentState = z.enum(["new", "recorded", "settled"]);
export type PaymentState = z.infer<typeof paymentState>;

export type Payment = z.infer<typeof paymentPayload> & {
  readonly id: string;
  readonly account: string;
  readonly state: PaymentState;
  /** The transaction the reader kept in place of this payment. */
  readonly standsFor: string | null;
};

export type Verdict =
  | { readonly type: "record"; readonly payment: Payment; readonly amount: Money }
  /** The bank's alert about a payment Wallet already gave, or the other way round. */
  | { readonly type: "same"; readonly payment: Payment }
  | {
      readonly type: "duplicate";
      readonly payment: Payment;
      /** What it looks like; none when that one is itself still waiting. */
      readonly match: Transaction | undefined;
    }
  | { readonly type: "check"; readonly payment: Payment };

/** Wallet and the bank's alert tell of one payment within minutes. */
const SAME_PAYMENT_S = 10 * 60;
/** An automation that ran twice for one tap. */
const RAN_TWICE_S = 60;
/** A bank posts a payment up to this many days after it. */
const POSTED_DAYS = 3;
/** The currencies whose amounts have three decimals: only there `5.000` may be five. */
const THREE_DECIMALS = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

function instrumentOf(currency: string, account: InstrumentId, ledger: Ledger) {
  const code = { ТГ: "KZT", US$: "USD" }[currency] ?? currency;
  const named = [...ledger.instruments.values()].filter(
    (each) => each.shortTitle === code || each.symbol === code,
  );
  // `$` is many currencies' sign: the account's own when it is one of them
  return named.find((each) => each.id === account) ?? (named.length === 1 ? named[0] : undefined);
}

/** The amount in its currency; null when either cannot be told for sure. */
export function paymentAmount(payment: Payment, ledger: Ledger): Money | null {
  const account = ledger.accountsById.get(payment.account);
  const instrument = account && instrumentOf(payment.currency, account.instrument, ledger);
  if (!instrument) {
    return null;
  }
  let text = payment.amount.trim();
  if (/^\d{1,3}[.,]\d{3}$/.test(text)) {
    if (THREE_DECIMALS.has(instrument.shortTitle)) {
      return null;
    }
    text = text.replace(/[.,]/, "");
  }
  const units = parseAmount(text);
  return units === null || units <= 0 ? null : { units, instrument: instrument.id };
}

const sameMoney = (a: Money | null, b: Money | null) =>
  a !== null && b !== null && a.units === b.units && a.instrument === b.instrument;

/** What to do with each payment, the earliest first. Nothing is said of those that need nothing. */
export function judge(
  payments: ReadonlyArray<Payment>,
  transactions: ReadonlyArray<Transaction>,
  ledger: Ledger,
): Array<Verdict> {
  const sorted = [...payments].sort((a, b) => a.created - b.created);
  const imported = new Set(payments.map((payment) => payment.id));
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const amounts = new Map(payments.map((p) => [p.id, paymentAmount(p, ledger)]));
  /** Rows and payments that already stand for another one: two equal purchases take two of them. */
  const taken = new Set(payments.flatMap(({ standsFor }) => standsFor ?? []));

  const earlier = (payment: Payment, index: number, seconds: number, sameSource: boolean) =>
    sorted
      .slice(0, index)
      .findLast(
        (other) =>
          !taken.has(other.id) &&
          other.account === payment.account &&
          other.kind === payment.kind &&
          (other.source === payment.source) === sameSource &&
          payment.created - other.created <= seconds &&
          sameMoney(amounts.get(other.id) ?? null, amounts.get(payment.id) ?? null),
      );
  const posted = (payment: Payment, amount: Money) => {
    const last = shiftDate(payment.date, POSTED_DAYS);
    return transactions
      .filter(
        (t) =>
          !t.deleted &&
          !imported.has(t.id) &&
          !taken.has(t.id) &&
          t.outcomeAccount === payment.account &&
          t.date >= payment.date &&
          t.date <= last &&
          movementOf(t, ledger.accountsById) === "expense" &&
          (sameMoney(amount, { units: toUnits(t.outcome), instrument: t.outcomeInstrument }) ||
            (t.opOutcome !== null &&
              t.opOutcomeInstrument !== null &&
              sameMoney(amount, {
                units: toUnits(t.opOutcome),
                instrument: t.opOutcomeInstrument,
              }))),
      )
      .sort((a, b) => a.date.localeCompare(b.date))[0];
  };

  return sorted.flatMap((payment, index): Array<Verdict> => {
    const amount = amounts.get(payment.id) ?? null;
    const twin = earlier(payment, index, SAME_PAYMENT_S, false);
    if (twin) {
      taken.add(twin.id).add(payment.id);
      return payment.state === "new" ? [{ type: "same", payment }] : [];
    }
    if (payment.state === "settled") {
      return [];
    }
    if (payment.state === "recorded") {
      const own = byId.get(payment.id);
      const compared = payment.kind === "expense" && own && !own.deleted;
      const match = compared && amount ? posted(payment, amount) : undefined;
      if (!match) {
        return [];
      }
      taken.add(match.id);
      return [{ type: "duplicate", payment, match }];
    }
    if (
      payment.kind !== "expense" ||
      !amount ||
      // what the account was charged is not known yet
      amount.instrument !== ledger.accountsById.get(payment.account)?.instrument
    ) {
      return [{ type: "check", payment }];
    }
    const match = posted(payment, amount);
    if (match) {
      taken.add(match.id);
      return [{ type: "duplicate", payment, match }];
    }
    const again = earlier(payment, index, RAN_TWICE_S, true);
    if (again && foldPayee(again.merchant) === foldPayee(payment.merchant)) {
      return [{ type: "duplicate", payment, match: byId.get(again.id) }];
    }
    return [{ type: "record", payment, amount }];
  });
}

/** The expense a payment becomes, with the payee and the category that shop's earlier ones have. */
export function paymentTransaction(
  payment: Payment,
  amount: Money,
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
): Transaction | null {
  const account = ledger.accountsById.get(payment.account);
  if (!account) {
    return null;
  }
  const name = foldPayee(payment.merchant);
  const titleOf = (id: string | null) => (id ? ledger.merchantsById.get(id)?.title : undefined);
  const before = name
    ? history.filter((t) =>
        [t.payee, t.originalPayee, titleOf(t.merchant)].some((text) => foldPayee(text) === name),
      )
    : [];
  const merchant =
    before.find((t) => titleOf(t.merchant) !== undefined)?.merchant ??
    (name ? ledger.merchants.find((each) => foldPayee(each.title) === name)?.id : undefined);
  const tags = suggestCategories(
    before,
    ledger,
    {
      kind: "expense",
      amount,
      account: account.id,
      payee: payeeValue.text(payment.merchant),
      today: dateOf(payment.date),
    },
    1,
  );
  return {
    ...buildTransaction(
      {
        kind: "expense",
        account,
        amount,
        date: payment.date,
        merchant,
        payee: titleOf(merchant ?? null) ?? payment.merchant,
        tags,
      },
      { user: ledger.user.id, id: payment.id, now: payment.created },
    ),
    // a payee renamed or a category picked later is found by this wording next time
    originalPayee: payment.merchant || null,
  };
}

/** The form's values for a payment the reader has to look at. */
export function paymentValues(payment: Payment, ledger: Ledger, locale: string): EditorValues {
  const amount = paymentAmount(payment, ledger);
  const instrument = ledger.accountsById.get(payment.account)?.instrument;
  return {
    ...newValues(ledger, payment.account),
    kind: payment.kind === "refund" ? "income" : payment.kind,
    amount: amount ? amountInputText(amount.units, locale) : "",
    currency: amount && amount.instrument !== instrument ? String(amount.instrument) : "",
    payee: payment.merchant ? payeeValue.text(payment.merchant) : "",
    date: payment.date,
  };
}
