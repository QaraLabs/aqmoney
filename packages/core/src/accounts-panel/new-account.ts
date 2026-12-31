import type { Ledger } from "#/hooks/use-ledger.ts";
import { UNDATED } from "#/lib/ledger.ts";
import { evaluateAmount, fromUnits } from "#/lib/money.ts";
import type { InstrumentId, Units } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Company } from "#/shared/api/zenmoney/companies.ts";
import { buildTransaction } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { parseBalance } from "./set-balance.ts";
import { parseSyncIds } from "./sync-ids.ts";

// An account the reader adds by hand, and the rows it is saved as. Both servers take a new account in a diff.

export const NEW_ACCOUNT_TYPES = ["ccard", "checking", "cash", "deposit", "loan"] as const;
export type NewAccountType = (typeof NEW_ACCOUNT_TYPES)[number];

export const newAccountTypeLabel: Record<NewAccountType, () => string> = {
  ccard: m.account_type_card,
  checking: m.account_type_bank,
  cash: m.account_type_cash,
  deposit: m.account_type_deposit,
  loan: m.account_type_loan,
};

export const PAYOUTS = ["month", "quarter", "year", "end"] as const;
export type Payout = (typeof PAYOUTS)[number];

export const payoutLabel: Record<Payout, () => string> = {
  month: m.account_payout_month,
  quarter: m.account_payout_quarter,
  year: m.account_payout_year,
  end: m.account_payout_end,
};

const payoffs: Record<Payout, Pick<Account, "payoffStep" | "payoffInterval">> = {
  month: { payoffStep: 1, payoffInterval: "month" },
  quarter: { payoffStep: 3, payoffInterval: "month" },
  year: { payoffStep: 1, payoffInterval: "year" },
  end: { payoffStep: 0, payoffInterval: null },
};

/** Amounts and numbers as typed. */
export interface NewAccountValues {
  readonly type: NewAccountType;
  /** Blank for `defaultTitle`. */
  readonly title: string;
  /** The bank, by ZenMoney's company id. */
  readonly company: number | null;
  readonly instrument: InstrumentId;
  /** What it holds now; for a loan, what is still owed. */
  readonly balance: string;
  readonly digits: string;
  readonly creditLimit: string;
  readonly inBalance: boolean;
  readonly savings: boolean;
  /** What a deposit or a loan began with; blank when that is what it holds now. */
  readonly opening: string;
  readonly startDate: string;
  /** In months. */
  readonly term: string;
  /** Percent a year; blank for none. */
  readonly rate: string;
  /** A deposit's interest is added to it. */
  readonly capitalization: boolean;
  readonly payout: Payout;
  /** A loan is repaid in equal payments, else in ones that get smaller. */
  readonly equal: boolean;
}

export const newAccountValues = (instrument: InstrumentId, today: string): NewAccountValues => ({
  type: "ccard",
  title: "",
  company: null,
  instrument,
  balance: "",
  digits: "",
  creditLimit: "",
  inBalance: true,
  savings: false,
  opening: "",
  startDate: today,
  term: "",
  rate: "",
  capitalization: true,
  payout: "month",
  equal: true,
});

const hasTerms = (type: NewAccountType) => type === "deposit" || type === "loan";

/** Another type. What is put away or owed stays out of the balance unless the reader says otherwise. */
export const withType = (values: NewAccountValues, type: NewAccountType): NewAccountValues => ({
  ...values,
  type,
  ...(hasTerms(type) !== hasTerms(values.type) && { inBalance: !hasTerms(type) }),
});

/** What is asked about an account of this type. */
export const newAccountFields = (type: NewAccountType) => ({
  bank: type !== "cash",
  digits: type === "ccard" || type === "checking",
  creditLimit: type === "ccard",
  terms: hasTerms(type),
  // a deposit is savings as it is
  savings: !hasTerms(type),
});

/** What it is called until the reader names it: its bank, or what it is. */
export const defaultTitle = (
  { type, company }: Pick<NewAccountValues, "type" | "company">,
  companies: ReadonlyMap<number, Company> | undefined,
): string =>
  (company !== null && newAccountFields(type).bank ? companies?.get(company)?.title : undefined) ??
  newAccountTypeLabel[type]();

export type NewAccountProblems = Partial<
  Record<"balance" | "digits" | "creditLimit" | "opening" | "term" | "rate", string>
>;

export type NewAccountRows =
  | { readonly problems: NewAccountProblems }
  | {
      readonly problems?: undefined;
      readonly account: Account;
      readonly transaction?: Transaction;
    };

/** The rows to save, or what is wrong with what was typed. */
export function newAccountRows(
  values: NewAccountValues,
  context: { readonly user: number; readonly title: string; readonly id: string },
): NewAccountRows {
  const { type, instrument } = values;
  const fields = newAccountFields(type);
  const problems: NewAccountProblems = {};
  const amount = (
    field: "balance" | "creditLimit" | "opening",
    parse: (text: string) => Units | null,
  ): Units => {
    const units = values[field].trim() === "" ? 0 : parse(values[field]);
    if (units === null || (field !== "balance" && units < 0)) {
      problems[field] = m.editor_problem_amount_invalid();
    }
    return units ?? 0;
  };

  const balance = amount("balance", parseBalance);
  const creditLimit = fields.creditLimit ? amount("creditLimit", evaluateAmount) : 0;
  const ids = fields.digits ? parseSyncIds(values.digits) : [];
  if (!ids) {
    problems.digits = m.account_digits_invalid();
  }
  // a debt is a debt whether or not it was typed with a minus
  const owed = type === "loan" ? Math.abs(balance) : 0;
  let start = balance;
  let terms: Partial<Account> = {};
  if (fields.terms) {
    start = amount("opening", evaluateAmount) || Math.abs(balance);
    if (start === 0 && !problems.opening && !problems.balance) {
      problems.balance = m.editor_problem_amount_invalid();
    }
    const months = /^\s*\d{1,4}\s*$/.test(values.term) ? Number(values.term) : 0;
    if (months < 1) {
      problems.term = m.account_term_invalid();
    }
    const rate = values.rate.trim() === "" ? 0 : evaluateAmount(values.rate);
    const percent = rate === null ? -1 : fromUnits(rate);
    if (percent < 0 || percent >= 100) {
      problems.rate = m.account_rate_invalid();
    }
    terms = {
      percent,
      startDate: values.startDate,
      endDateOffset: months,
      endDateOffsetInterval: "month",
      capitalization: type === "loan" ? values.equal : values.capitalization,
      ...payoffs[type === "loan" ? "month" : values.payout],
    };
  }
  if (Object.keys(problems).length > 0) {
    return { problems };
  }

  const account: Account = {
    id: context.id,
    changed: 0,
    user: context.user,
    role: null,
    instrument,
    company: fields.bank ? values.company : null,
    type,
    title: values.title.trim() || context.title,
    syncID: ids?.length ? ids : null,
    balance: fromUnits(fields.terms ? 0 : balance),
    startBalance: fromUnits(start),
    creditLimit: fromUnits(creditLimit),
    inBalance: values.inBalance,
    savings: type === "deposit" || (fields.savings && values.savings),
    enableCorrection: false,
    balanceCorrectionType: "request",
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...terms,
  };
  const held = type === "loan" ? -owed : balance;
  if (!fields.terms || held === 0) {
    return { account };
  }
  // `startBalance` is not part of the balance here, so what it holds is a row that belongs to no day (lib/ledger.ts)
  return {
    account,
    transaction: buildTransaction(
      {
        kind: held > 0 ? "income" : "expense",
        account,
        amount: { units: Math.abs(held), instrument },
        tags: [],
        date: UNDATED,
      },
      { user: context.user },
    ),
  };
}

/** Banks for a list: the reader's own first, then those of their country, then the rest, each by name. */
export function bankChoices(
  companies: ReadonlyMap<number, Company>,
  { accounts, user }: Pick<Ledger, "accounts" | "user">,
  locale: string,
): Array<Company> {
  const used = new Set(accounts.map((account) => account.company));
  const rank = ({ id, country }: Company) =>
    used.has(id) ? 0 : country !== null && country === user.country ? 1 : 2;
  const { compare } = new Intl.Collator(locale);
  return [...companies.values()].sort((a, b) => rank(a) - rank(b) || compare(a.title, b.title));
}
