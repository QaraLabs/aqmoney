import type { Ledger } from "#/hooks/use-ledger.ts";
import { movementOf } from "#/lib/ledger.ts";
import {
  amountInputText,
  convert,
  evaluateAmount,
  money,
  negate,
  roundUnits,
  sumMoney,
  toUnits,
} from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import { otherHolder } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { buildMerchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import { buildTransaction, InvalidDraftError } from "#/shared/api/zenmoney/transactions.ts";
import type {
  DraftProblem,
  Transaction,
  TransactionDraft,
} from "#/shared/api/zenmoney/transactions.ts";

// The editor's values and the transaction they become. The form holds text as typed (an amount
// may be `1200+350*2`); turning it into a row goes through `buildTransaction`, whose problems the
// editor shows next to the field they belong to.

// Lent and borrowed are ZenMoney's debts: a transfer between one of the reader's accounts and the
// debt account, naming the person as the payee (`lib/ledger.ts` reads them back as "debt").
export type EditorKind = "expense" | "income" | "transfer" | "lent" | "borrowed";
/** Money earned, spent or moved: what a plan can be too. */
export const EDITOR_KINDS: ReadonlyArray<EditorKind> = ["expense", "income", "transfer"];
/** Debts, which the transaction editor offers after them when there is a debt account. */
export const DEBT_KINDS: ReadonlyArray<EditorKind> = ["lent", "borrowed"];

export const isDebtKind = (kind: EditorKind): kind is "lent" | "borrowed" =>
  kind === "lent" || kind === "borrowed";

export interface EditorValues {
  readonly kind: EditorKind;
  /** What was spent, earned, lent or borrowed; for a transfer, what left `from`. Text as typed, math allowed. */
  readonly amount: string;
  /** A transfer between currencies: what arrived in `to`, in its currency. */
  readonly received: string;
  /** Expense, income and debts: the reader's account. */
  readonly account: string;
  readonly from: string;
  readonly to: string;
  /** Tag ids; the first is the category. ZenMoney allows several on an expense or an income. */
  readonly categories: ReadonlyArray<string>;
  /** `merchant:<id>`, `payee:<text>`, or ''. For a debt, the person. */
  readonly payee: string;
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly comment: string;
  /**
   * Expense or income in another currency than the account's: its instrument id, or '' for the
   * account's own. Then `amount` is in that currency and `charged` is what the account paid.
   */
  readonly currency: string;
  /** What the account was charged when `currency` is another one. Text as typed, math allowed. */
  readonly charged: string;
  /** A fiscal receipt's QR text, scanned or kept from the row; '' for none. */
  readonly qrCode: string;
}

export type EditorField = "amount" | "received" | "charged" | "account" | "from" | "to" | "payee";
export type EditorProblem =
  | DraftProblem
  | "amount-invalid"
  | "received-missing"
  | "charged-missing"
  | "account-missing"
  | "account-not-yours"
  | "person-missing";

export const payeeValue = {
  merchant: (id: string) => `merchant:${id}`,
  text: (text: string) => `payee:${text}`,
};

/** A row's payee as the editor's value; one deleted since falls back to the name the row was saved with. */
export function payeeOf(t: Pick<Transaction, "merchant" | "payee">, ledger: Ledger): string {
  const merchant = t.merchant ? ledger.merchantsById.get(t.merchant) : undefined;
  return merchant ? payeeValue.merchant(merchant.id) : t.payee ? payeeValue.text(t.payee) : "";
}

/** The debt account debts are written to: ZenMoney keeps one per user, open unless the reader archived it. */
export function debtAccountOf(ledger: Ledger): Account | undefined {
  const debts = [...ledger.accountsById.values()].filter((a) => a.type === "debt");
  return debts.find((a) => !a.archive) ?? debts[0];
}

/** The first of `wanted` the reader can enter on (open, and theirs), else an everyday card. */
function startAccount(ledger: Ledger, wanted: ReadonlyArray<string | undefined>): string {
  const usable = ledger.accounts.filter((a) => a.type !== "debt" && !othersOf(ledger, a));
  const chosen =
    wanted.map((id) => usable.find((a) => a.id === id)).find((account) => account !== undefined) ??
    usable.find(
      (a) => a.type === "ccard" && a.inBalance && !a.savings && a.instrument === ledger.currency,
    ) ??
    usable.find((a) => a.inBalance) ??
    usable[0];
  return chosen?.id ?? "";
}

/** A new entry on `account`, the one the screen is filtered to, else on the first of `defaults`. */
export function newValues(
  ledger: Ledger,
  account: string | undefined,
  today: Date = new Date(),
  defaults: ReadonlyArray<string> = [],
): EditorValues {
  const first = startAccount(ledger, [account, ...defaults]);
  // another account, not another currency of the same one
  const whole = ledger.joined.get(first);
  const second =
    ledger.accounts.find(
      (a) => a.id !== first && a.type !== "debt" && !whole?.accounts.some((s) => s.id === a.id),
    )?.id ?? "";
  return {
    kind: "expense",
    amount: "",
    received: "",
    account: first,
    from: first,
    to: second,
    categories: [],
    payee: "",
    date: isoDate(today),
    comment: "",
    currency: "",
    charged: "",
    qrCode: "",
  };
}

/** The values of an existing row. */
export function valuesOf(t: Transaction, ledger: Ledger, locale: string): EditorValues {
  const amountText = (amount: number) => amountInputText(toUnits(amount), locale);
  const movement = movementOf(t, ledger.accountsById);
  const isDebt = (id: string | null) => ledger.accountsById.get(id ?? "")?.type === "debt";
  const kind: EditorKind =
    movement === "income" || movement === "expense"
      ? movement
      : movement === "debt"
        ? isDebt(t.incomeAccount)
          ? "lent"
          : "borrowed"
        : "transfer";
  // the reader's side of the row: where an income or a borrowed sum arrived, else where money left
  const intoMine = kind === "income" || kind === "borrowed";
  // an expense or income paid in another currency: the amount is that one, the charge the account's
  const [opAmount, opInstrument] =
    kind === "income"
      ? [t.opIncome, t.opIncomeInstrument]
      : kind === "expense"
        ? [t.opOutcome, t.opOutcomeInstrument]
        : [null, null];
  const charged = amountText(intoMine ? t.income : t.outcome);
  const original = opAmount !== null && opInstrument !== null && opAmount > 0;
  return {
    kind,
    amount: original ? amountText(opAmount) : charged,
    currency: original ? String(opInstrument) : "",
    charged: original ? charged : "",
    received:
      kind === "transfer" && t.incomeInstrument !== t.outcomeInstrument ? amountText(t.income) : "",
    account: (intoMine ? t.incomeAccount : t.outcomeAccount) ?? "",
    from: t.outcomeAccount ?? "",
    to: t.incomeAccount ?? "",
    // a category deleted since names nothing; the rest keep their order
    categories: (t.tag ?? []).filter((id) => ledger.tagsById.has(id)),
    payee: payeeOf(t, ledger),
    date: t.date,
    comment: t.comment ?? "",
    qrCode: t.qrCode ?? "",
  };
}

/** Whether a transfer between these accounts needs the received amount typed separately. */
export function crossCurrency(values: EditorValues, ledger: Ledger): boolean {
  const from = ledger.accountsById.get(values.from);
  const to = ledger.accountsById.get(values.to);
  return values.kind === "transfer" && !!from && !!to && from.instrument !== to.instrument;
}

/** The instrument an expense or income is entered in when it is not the account's, else null. */
export function originalCurrency(values: EditorValues, ledger: Ledger): number | null {
  const account = ledger.accountsById.get(values.account);
  const currency = Number(values.currency);
  return (values.kind === "expense" || values.kind === "income") &&
    values.currency !== "" &&
    account !== undefined &&
    currency !== account.instrument
    ? currency
    : null;
}

/** What an amount in another currency comes to in the account's at today's rate: the charged amount's placeholder. */
export function suggestedCharged(values: EditorValues, ledger: Ledger): Money | null {
  const account = ledger.accountsById.get(values.account);
  const currency = originalCurrency(values, ledger);
  const units = evaluateAmount(values.amount);
  if (!account || currency === null || units === null || units <= 0) {
    return null;
  }
  if (!ledger.instruments.has(currency)) {
    return null;
  }
  const { money: converted } = convert(
    { units, instrument: currency },
    account.instrument,
    ledger.instruments,
  );
  return { units: roundUnits(converted.units, 2), instrument: converted.instrument };
}

/** What a cross-currency transfer would bring at today's rate, offered as the received amount's placeholder. */
export function suggestedReceived(values: EditorValues, ledger: Ledger): Money | null {
  const from = ledger.accountsById.get(values.from);
  const to = ledger.accountsById.get(values.to);
  const units = evaluateAmount(values.amount);
  if (!from || !to || units === null || units <= 0) {
    return null;
  }
  const { money: converted } = convert(
    { units, instrument: from.instrument },
    to.instrument,
    ledger.instruments,
  );
  // a suggestion in cents, as the amount would be typed
  return { units: roundUnits(converted.units, 2), instrument: converted.instrument };
}

const fieldOf: Record<EditorProblem, EditorField> = {
  "amount-invalid": "amount",
  "amount-not-positive": "amount",
  "currency-mismatch": "amount",
  "received-missing": "received",
  "charged-missing": "charged",
  "account-missing": "account",
  "account-not-yours": "account",
  "person-missing": "payee",
  "same-account": "to",
};

export type DraftResult =
  | { readonly ok: true; readonly draft: TransactionDraft }
  | { readonly ok: false; readonly field: EditorField; readonly problem: EditorProblem };

const fail = (problem: EditorProblem): DraftResult => ({
  ok: false,
  field: fieldOf[problem],
  problem,
});

/** The values as a draft for `buildTransaction`, or the first problem and the field it belongs to. */
export function toDraft(values: EditorValues, ledger: Ledger): DraftResult {
  const units = evaluateAmount(values.amount);
  if (units === null) {
    return fail("amount-invalid");
  }
  const [merchantId, payeeText] = values.payee.startsWith("merchant:")
    ? [
        values.payee.slice("merchant:".length),
        ledger.merchantsById.get(values.payee.slice("merchant:".length))?.title,
      ]
    : [null, values.payee.startsWith("payee:") ? values.payee.slice("payee:".length) : null];
  const details = {
    date: values.date,
    merchant: merchantId,
    payee: payeeText ?? null,
    comment: values.comment,
    qrCode: values.qrCode,
  };

  if (values.kind === "transfer") {
    const from = ledger.accountsById.get(values.from);
    const to = ledger.accountsById.get(values.to);
    if (!from) {
      return { ok: false, field: "from", problem: "account-missing" };
    }
    if (!to) {
      return { ok: false, field: "to", problem: "account-missing" };
    }
    // money goes into another user's personal account, never out of it (docs/internals/shared-access.md)
    if (othersOf(ledger, from)) {
      return { ok: false, field: "from", problem: "account-not-yours" };
    }
    let income: Money = { units, instrument: to.instrument };
    if (from.instrument !== to.instrument) {
      const received = evaluateAmount(values.received);
      if (values.received.trim() === "") {
        return fail("received-missing");
      }
      if (received === null) {
        return { ok: false, field: "received", problem: "amount-invalid" };
      }
      if (received <= 0) {
        return { ok: false, field: "received", problem: "amount-not-positive" };
      }
      income = { units: received, instrument: to.instrument };
    }
    return check({
      ...details,
      kind: "transfer",
      from,
      to,
      outcome: { units, instrument: from.instrument },
      income,
    });
  }

  const account = ledger.accountsById.get(values.account);
  if (!account) {
    return fail("account-missing");
  }
  if (othersOf(ledger, account)) {
    return fail("account-not-yours");
  }
  if (isDebtKind(values.kind)) {
    const debt = debtAccountOf(ledger);
    if (!debt) {
      return fail("account-missing");
    }
    // a debt is owed by someone: ZenMoney sums debts per person
    if (!merchantId && !payeeText?.trim()) {
      return fail("person-missing");
    }
    const amount = { units, instrument: account.instrument };
    return check({ ...details, kind: "debt", direction: values.kind, account, debt, amount });
  }
  const currency = originalCurrency(values, ledger);
  let amount: Money = { units, instrument: account.instrument };
  let original: Money | null = null;
  if (currency !== null) {
    // typed in the purchase's currency; the account's leg is what it was charged
    const charged = evaluateAmount(values.charged);
    if (values.charged.trim() === "") {
      return fail("charged-missing");
    }
    if (charged === null) {
      return { ok: false, field: "charged", problem: "amount-invalid" };
    }
    if (charged <= 0) {
      return { ok: false, field: "charged", problem: "amount-not-positive" };
    }
    original = { units, instrument: currency };
    amount = { units: charged, instrument: account.instrument };
  }
  return check({
    ...details,
    kind: values.kind,
    account,
    amount,
    original,
    tags: values.categories,
  });
}

/**
 * The payee record a save creates: a name typed into the editor becomes one of ZenMoney's payees, as its own apps make
 * it, so it is listed, found and renamed like the rest. A text the row already had (`initial`: a bank import's
 * wording with no record) is left as it is.
 */
export function newPayee(
  values: EditorValues,
  initial: EditorValues,
  user: number,
): Merchant | null {
  if (values.kind === "transfer" || values.payee === initial.payee) {
    return null;
  }
  const title = values.payee.startsWith("payee:") ? values.payee.slice("payee:".length).trim() : "";
  return title ? buildMerchant({ title }, { user }) : null;
}

/** Whether an account is personal to another user of the account, which the server keeps from this one. */
const othersOf = (ledger: Ledger, account: Account) =>
  otherHolder(account, ledger.users, ledger.user.id) !== undefined;

/** Runs the builder's own checks, so the editor reports exactly what saving would refuse. */
function check(draft: TransactionDraft): DraftResult {
  try {
    buildTransaction(draft, { user: 0, now: 0, id: "check" });
    return { ok: true, draft };
  } catch (error) {
    if (error instanceof InvalidDraftError) {
      return fail(error.problem);
    }
    throw error;
  }
}

/**
 * The row to save: a new one from the draft, or the original with the draft's legs and details, so fields this
 * editor does not show (bank ids, the planned operation it came from) are kept.
 */
export function transactionFrom(
  draft: TransactionDraft,
  original: Transaction | undefined,
  user: number,
): Transaction {
  const built = buildTransaction(draft, { user });
  if (!original) {
    return built;
  }
  return {
    ...original,
    incomeAccount: built.incomeAccount,
    outcomeAccount: built.outcomeAccount,
    incomeInstrument: built.incomeInstrument,
    outcomeInstrument: built.outcomeInstrument,
    income: built.income,
    outcome: built.outcome,
    tag: built.tag,
    merchant: built.merchant,
    payee: built.payee,
    comment: built.comment,
    date: built.date,
    qrCode: built.qrCode,
    opIncome: built.opIncome,
    opIncomeInstrument: built.opIncomeInstrument,
    opOutcome: built.opOutcome,
    opOutcomeInstrument: built.opOutcomeInstrument,
  };
}

/**
 * The account's balance once the edit is saved: today's balance, minus what the original row did to it, plus what
 * the edited one will. Null when the amount cannot be read yet.
 */
export function balanceAfter(
  account: Account,
  values: EditorValues,
  original: Transaction | undefined,
  ledger: Ledger,
): Money | null {
  // paid in another currency, the account moves by what it was charged
  const other = originalCurrency(values, ledger) !== null;
  const units = evaluateAmount(other ? values.charged : values.amount);
  if (units === null) {
    return null;
  }
  const effects: Array<Money> = [money(account.balance, account.instrument)];
  if (original && !original.deleted) {
    if (original.incomeAccount === account.id) {
      effects.push(negate(money(original.income, original.incomeInstrument)));
    }
    if (original.outcomeAccount === account.id) {
      effects.push(money(original.outcome, original.outcomeInstrument));
    }
  }
  const value: Money = { units, instrument: account.instrument };
  if (values.kind !== "transfer") {
    if (values.account === account.id) {
      effects.push(values.kind === "income" || values.kind === "borrowed" ? value : negate(value));
    }
  } else {
    if (values.from === account.id) {
      effects.push(negate(value));
    }
    if (values.to === account.id) {
      // what arrives: the amount typed for it between currencies, else the same amount
      const into = crossCurrency(values, ledger) ? evaluateAmount(values.received) : units;
      if (into === null) {
        return null;
      }
      effects.push({ units: into, instrument: account.instrument });
    }
  }
  return sumMoney(account.instrument, effects);
}
