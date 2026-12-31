import { z } from "zod/mini";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { movementOf } from "@aqmoney/core/lib/ledger.ts";
import { foldPayee } from "@aqmoney/core/lib/merchant-usage.ts";
import { amountInputText, parseAmount, toUnits } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId, Money } from "@aqmoney/core/lib/money.ts";
import { compareDates, dateOf } from "@aqmoney/core/lib/month.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { buildTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { newValues, payeeValue } from "@aqmoney/core/transaction-editor/draft.ts";
import type { EditorValues } from "@aqmoney/core/transaction-editor/draft.ts";
import { suggestCategories } from "@aqmoney/core/transaction-editor/suggest.ts";

import { matchAccount, resolveCurrencySide } from "./match.ts";
import type { MatchContext } from "./match.ts";

// What becomes of a payment Shortcuts handed over (shortcuts/PaymentsModule.swift): recorded when its account,
// amount and currency are clear, left to the reader when it may be a duplicate or does not say enough.
// A payment's id is its transaction's, so recording one twice changes nothing.

/** What shortcuts/Payment.swift writes. */
export const paymentPayload = z.object({
  source: z.enum(["wallet", "bank"]),
  kind: z.enum(["expense", "refund", "transfer"]),
  /** As the bank or Wallet wrote it; empty when it could not be read. */
  amount: z.string(),
  /** An ISO code or a symbol; empty when none was given. */
  currency: z.string(),
  merchant: z.string(),
  /** Wallet card/pass name or bank app label; empty when omitted. */
  card: z.optional(z.string()),
  /** Last four digits only when explicitly marked in the alert or card label. */
  cardDigits: z.optional(z.string()),
  date: z.string().check(z.regex(/^\d{4}-\d\d-\d\d$/)),
  created: z.int(),
});

/** `recorded` ones are still compared with what the bank brings later; `settled` ones the reader has decided on. */
export const paymentState = z.enum(["new", "recorded", "settled"]);
export type PaymentState = z.infer<typeof paymentState>;

export type Payment = Omit<z.infer<typeof paymentPayload>, "card" | "cardDigits"> & {
  readonly id: string;
  /** Empty while waiting for automatic card-to-account matching. */
  readonly account: string;
  readonly card: string;
  readonly cardDigits: string;
  readonly state: PaymentState;
  /** The transaction the reader kept in place of this payment. */
  readonly standsFor: string | null;
};

export type CheckReason = "account" | "refund" | "transfer" | "currency" | "amount";

export type Verdict =
  | {
      readonly type: "record";
      readonly payment: Payment;
      readonly account: string;
      readonly amount: Money;
    }
  /** The bank's alert about a payment Wallet already gave, or the other way round. */
  | { readonly type: "same"; readonly payment: Payment }
  | {
      readonly type: "duplicate";
      readonly payment: Payment;
      readonly account: string;
      /** What it looks like; none when that one is itself still waiting. */
      readonly match: Transaction | undefined;
    }
  | {
      readonly type: "check";
      readonly payment: Payment;
      readonly account: string | null;
      readonly reason: CheckReason;
    };

/** Wallet and the bank's alert tell of one payment within minutes. */
const SAME_PAYMENT_S = 10 * 60;
/** An automation that ran twice for one tap. */
const RAN_TWICE_S = 60;
/** A bank posts a payment up to this many days after it. */
const POSTED_DAYS = 3;
/** The currencies whose amounts have three decimals: only there `5.000` may be five. */
const THREE_DECIMALS = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

function instrumentOf(currency: string, preferred: InstrumentId | undefined, ledger: Ledger) {
  const code = { ТГ: "KZT", РУБ: "RUB", US$: "USD" }[currency] ?? currency;
  const named = [...ledger.instruments.values()].filter(
    (each) => each.shortTitle === code || each.symbol === code,
  );
  // `$` is many currencies' sign: prefer the matched account's currency (or the user's main currency) when one of them
  return (
    (preferred !== undefined ? named.find((each) => each.id === preferred) : undefined) ??
    named.find((each) => each.id === ledger.currency) ??
    (named.length === 1 ? named[0] : undefined)
  );
}

/** The amount in its currency; null when either cannot be told for sure. */
export function paymentAmount(
  payment: Pick<Payment, "account" | "amount" | "currency">,
  ledger: Ledger,
  accountId?: string | null,
): Money | null {
  const resolvedId = accountId ?? payment.account;
  const account = resolvedId ? ledger.accountsById.get(resolvedId) : undefined;
  const instrument = instrumentOf(payment.currency, account?.instrument, ledger);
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
  context: MatchContext = {},
): Array<Verdict> {
  const sorted = [...payments].sort((a, b) => a.created - b.created);
  const imported = new Set(payments.map((payment) => payment.id));
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const resolvedAccounts = new Map<string, string | null>();
  const amounts = new Map<string, Money | null>();

  for (const payment of sorted) {
    const base = matchAccount(payment, ledger, context);
    const amount = paymentAmount(payment, ledger, base?.id ?? null);
    const finalAccount =
      base && !payment.account ? resolveCurrencySide(base, amount, ledger) : base;
    resolvedAccounts.set(payment.id, finalAccount?.id ?? null);
    amounts.set(
      payment.id,
      finalAccount ? paymentAmount(payment, ledger, finalAccount.id) : amount,
    );
  }

  /** Rows and payments that already stand for another one: two equal purchases take two of them. */
  const taken = new Set(payments.flatMap(({ standsFor }) => standsFor ?? []));

  const earlier = (
    payment: Payment,
    accountId: string,
    index: number,
    seconds: number,
    sameSource: boolean,
  ) =>
    sorted
      .slice(0, index)
      .findLast(
        (other) =>
          !taken.has(other.id) &&
          resolvedAccounts.get(other.id) === accountId &&
          other.kind === payment.kind &&
          (other.source === payment.source) === sameSource &&
          payment.created - other.created <= seconds &&
          sameMoney(amounts.get(other.id) ?? null, amounts.get(payment.id) ?? null),
      );
  const posted = (payment: Payment, accountId: string, amount: Money) => {
    const last = shiftDate(payment.date, POSTED_DAYS);
    return transactions
      .filter(
        (t) =>
          !t.deleted &&
          !imported.has(t.id) &&
          !taken.has(t.id) &&
          t.outcomeAccount === accountId &&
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
      .sort((a, b) => compareDates(a.date, b.date))[0];
  };

  return sorted.flatMap((payment, index): Array<Verdict> => {
    const accountId = resolvedAccounts.get(payment.id) ?? null;
    const amount = amounts.get(payment.id) ?? null;
    if (accountId) {
      const twin = earlier(payment, accountId, index, SAME_PAYMENT_S, false);
      if (twin) {
        taken.add(twin.id).add(payment.id);
        return payment.state === "new" ? [{ type: "same", payment }] : [];
      }
    }
    if (payment.state === "settled") {
      return [];
    }
    if (payment.state === "recorded") {
      const own = byId.get(payment.id);
      if (payment.kind !== "expense" || !own || own.deleted || !accountId || !amount) {
        return [];
      }
      const match = posted(payment, accountId, amount);
      if (!match) {
        return [];
      }
      taken.add(match.id);
      return [{ type: "duplicate", payment, account: accountId, match }];
    }
    if (!accountId) {
      return [{ type: "check", payment, account: null, reason: "account" }];
    }
    if (payment.kind === "refund") {
      return [{ type: "check", payment, account: accountId, reason: "refund" }];
    }
    if (payment.kind === "transfer") {
      return [{ type: "check", payment, account: accountId, reason: "transfer" }];
    }
    if (!amount) {
      return [{ type: "check", payment, account: accountId, reason: "amount" }];
    }
    if (amount.instrument !== ledger.accountsById.get(accountId)?.instrument) {
      // what the account was charged is not known yet
      return [{ type: "check", payment, account: accountId, reason: "currency" }];
    }
    const match = posted(payment, accountId, amount);
    if (match) {
      taken.add(match.id);
      return [{ type: "duplicate", payment, account: accountId, match }];
    }
    const again = earlier(payment, accountId, index, RAN_TWICE_S, true);
    if (again && foldPayee(again.merchant) === foldPayee(payment.merchant)) {
      return [{ type: "duplicate", payment, account: accountId, match: byId.get(again.id) }];
    }
    return [{ type: "record", payment, account: accountId, amount }];
  });
}

/** The expense a payment becomes, with the payee and the category that shop's earlier ones have. */
export function paymentTransaction(
  payment: Payment,
  amount: Money,
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  accountId: string = payment.account,
): Transaction | null {
  const account = ledger.accountsById.get(accountId);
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
export function paymentValues(
  payment: Payment,
  ledger: Ledger,
  locale: string,
  accountId?: string | null,
): EditorValues {
  const resolved = accountId ?? (payment.account || undefined);
  const amount = paymentAmount(payment, ledger, resolved);
  const base = newValues(ledger, resolved);
  const chosenAccount = resolved || base.account;
  const instrument = ledger.accountsById.get(chosenAccount)?.instrument;
  return {
    ...base,
    kind: payment.kind === "refund" ? "income" : payment.kind,
    amount: amount ? amountInputText(amount.units, locale) : "",
    currency: amount && amount.instrument !== instrument ? String(amount.instrument) : "",
    payee: payment.merchant ? payeeValue.text(payment.merchant) : "",
    date: payment.date,
  };
}
