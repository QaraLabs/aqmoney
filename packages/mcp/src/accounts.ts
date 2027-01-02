// get_user, list_accounts, get_account_balances, upsert_accounts and get_instrument_rates, and
// the debt accounts the other tools share.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Json from "@aqmoney/engine/json/Json.ts";
import type * as Money from "@aqmoney/engine/money/Money.ts";
import * as Entities from "@aqmoney/engine/sync/entities.ts";
import {
  absent,
  add,
  count,
  creationRequest,
  batch,
  date,
  decode,
  fail,
  Flag,
  NoArguments,
  optional,
  RawAmount,
  signedAmount,
  Text,
  Texts,
} from "./arguments.ts";
import type { Mutable } from "./arguments.ts";
import { kinds } from "./Ledger.ts";
import type { Call } from "./Ledger.ts";
import { byName, compare, normalize } from "./text.ts";

// ---- get_user ----

const userOut = (call: Call) => {
  const { user } = call;
  // The settings are JSON the clients write; text that is not JSON is passed on as it is.
  const settings = Effect.try(() => Json.parse(user.planSettings)).pipe(
    Effect.orElseSucceed(() => user.planSettings),
  );
  return Effect.map(settings, (planSettings) => ({
    id: user.id,
    currency: call.code(user.currency),
    monthStartDay: Math.max(user.monthStartDay, 1),
    planBalanceMode: user.planBalanceMode,
    planSettings,
  }));
};

const noArguments = decode(NoArguments);

export const getUser = Effect.fnUntraced(function* (call: Call, args: unknown) {
  yield* noArguments(args);
  return yield* userOut(call);
});

// ---- update_user ----

const settingsArguments = decode(
  Schema.Struct({ currency: absent(Text), monthStartDay: absent(Schema.Int) }),
);

/** The two settings a client may change on its own user. */
export const updateUser = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* settingsArguments(args);
  const monthStartDay = input.monthStartDay ?? call.user.monthStartDay;
  const currency =
    input.currency === undefined || input.currency === null
      ? call.user.currency
      : yield* call.instrument(input.currency, "currency");
  if (input.monthStartDay !== undefined && (monthStartDay < 1 || monthStartDay > 31)) {
    return yield* fail("monthStartDay: must be 1-31");
  }
  const user = { ...call.user, currency, monthStartDay, changed: call.now };
  yield* call.push({ user: [user] });
  return yield* userOut({ ...call, user });
});

// ---- accounts ----

/** The tools call the protocol's "ccard" a card; the other types keep their names. */
export const typeName = (type: string): string => (type === "ccard" ? "card" : type);

const period = (step: number, interval: string): string =>
  `P${step}${interval.slice(0, 1).toUpperCase()}`;

const accountOut = (call: Call, account: Entities.Account, institutions: Institutions) => {
  const terms = account.type === "loan" || account.type === "deposit";
  const loan = account.type === "loan" && account.capitalization !== null;
  return {
    id: account.id,
    name: account.title,
    type: typeName(account.type),
    instrument: call.code(account.instrument),
    balance: account.balance,
    openingAmount: account.startBalance,
    creditLimit: account.creditLimit === null ? undefined : account.creditLimit,
    inBalance: account.inBalance,
    isArchived: account.archive,
    isSavings: account.savings,
    institution:
      account.company === null
        ? undefined
        : { id: account.company, name: institutions.get(account.company) ?? "" },
    externalIds: account.syncID !== null && account.syncID.length > 0 ? account.syncID : undefined,
    ...(terms && {
      openingDate: account.startDate ?? undefined,
      term:
        account.endDateOffset !== null && account.endDateOffsetInterval !== null
          ? period(account.endDateOffset, account.endDateOffsetInterval)
          : undefined,
      interestRate: account.percent ?? undefined,
      // Our reading of ZenMoney's wiki: a loan's capitalization flag means annuity payments.
      repaymentType: loan ? (account.capitalization ? "annuity" : "differentiated") : undefined,
      capitalization: loan ? undefined : (account.capitalization ?? undefined),
      payoffPeriod:
        account.payoffStep !== null && account.payoffStep > 0 && account.payoffInterval !== null
          ? period(account.payoffStep, account.payoffInterval)
          : undefined,
    }),
  };
};

type Institutions = ReadonlyMap<number, string>;

/** The names of the institutions these accounts are held at. */
const institutionsOf = Effect.fnUntraced(function* (
  call: Call,
  accounts: Iterable<Entities.Account>,
) {
  const used = new Set([...accounts].flatMap((account) => account.company ?? []));
  const names: Institutions =
    used.size === 0
      ? new Map()
      : new Map((yield* call.companies).map((company) => [company.id, company.title]));
  return names;
});

/** The live transactions with one of the accounts on either side. */
export const transactionsOn = Effect.fnUntraced(function* (
  call: Call,
  accounts: ReadonlyArray<string>,
) {
  if (accounts.length === 0) {
    return [];
  }
  const found = new Map<string, Entities.Transaction>();
  for (const side of ["incomeAccount", "outcomeAccount"]) {
    for (const transaction of yield* call.where(kinds.transaction, side, accounts)) {
      if (!transaction.deleted) {
        found.set(transaction.id, transaction);
      }
    }
  }
  return [...found.values()];
});

/** One virtual debt account: the user's debt operations with one counterparty in one currency. */
export interface DebtLine {
  readonly id: string;
  readonly name: string;
  readonly merchant: string | null;
  readonly payee: string | null;
  readonly instrument: number;
  readonly balance: Money.Money;
}

/** Names a virtual debt account: the currency and the merchant, or else the normalised payee. */
export const debtId = (currency: string, merchant: string | null, payee: string | null): string =>
  merchant !== null
    ? `debt:${currency}:m:${merchant}`
    : `debt:${currency}:p:${normalize(payee ?? "")}`;

/**
 * The virtual debt accounts, from the live debt transactions dated before `until` (or on it, when
 * inclusive); all of them without `until`. The counterparty is the merchant, else the payee; the
 * currency is the own account's, since a debt amount equals the own side; a positive balance is
 * owed to the user. How ZenMoney keys counterparties and currencies is not known
 * (docs/protocol/unknowns.md).
 */
export const debts = Effect.fnUntraced(function* (call: Call, until?: string, inclusive = true) {
  const lines = new Map<string, DebtLine>();
  const debt = call.debt?.id;
  if (debt === undefined) {
    return lines;
  }
  const merchants = yield* call.merchants;
  for (const transaction of yield* transactionsOn(call, [debt])) {
    const { date: day, merchant, payee } = transaction;
    if (until !== undefined && (day > until || (!inclusive && day === until))) {
      continue;
    }
    const lent = transaction.incomeAccount === debt;
    // Both sides on the debt account move nothing between the user and anyone.
    if (lent === (transaction.outcomeAccount === debt)) {
      continue;
    }
    // Money that left an own account is owed back; money that came in is owed less.
    const instrument = lent ? transaction.outcomeInstrument : transaction.incomeInstrument;
    const amount = lent ? transaction.outcome : -transaction.income;
    const id = debtId(call.code(instrument), merchant, payee);
    const line = lines.get(id) ?? {
      id,
      name: merchant !== null ? (merchants.get(merchant)?.title ?? "") : (payee ?? ""),
      merchant,
      payee: merchant !== null ? null : payee,
      instrument,
      balance: 0n,
    };
    lines.set(id, { ...line, balance: add(line.balance, amount) });
  }
  return lines;
});

export const listAccounts = Effect.fnUntraced(function* (call: Call, args: unknown) {
  yield* noArguments(args);
  const own = [...(yield* call.accounts).values()].filter((account) => account.type !== "debt");
  const institutions = yield* institutionsOf(call, own);
  const lines = [...(yield* debts(call)).values()];
  const data = [
    ...own.map((account) => accountOut(call, account, institutions)),
    ...lines.map((line) => ({
      id: line.id,
      name: line.name,
      type: "debt",
      instrument: call.code(line.instrument),
      balance: line.balance,
      inBalance: false,
      isArchived: false,
      isSavings: null,
      counterparty: { merchantId: line.merchant, payee: line.payee },
    })),
  ].sort(
    byName(
      (account) => account.name,
      (a, b) => compare(a.instrument, b.instrument),
    ),
  );
  const used = new Set([
    ...own.map((account) => account.instrument),
    ...lines.map((line) => line.instrument),
    call.user.currency,
  ]);
  yield* call.prefetchRates(used);
  const instrumentRates: Record<string, number> = {};
  for (const instrument of used) {
    // A currency without any rate is listed without one.
    const rate = yield* call.rate(instrument, call.today);
    if (rate !== undefined) {
      instrumentRates[call.code(instrument)] = rate;
    }
  }
  return { data, references: { user: yield* userOut(call), instrumentRates }, nextCursor: null };
});

// ---- get_account_balances ----

const BalancesArguments = Schema.Struct({
  accountIds: absent(Texts),
  dates: absent(Schema.Array(Schema.Struct({ date: Text, boundary: Text }))),
});
const balancesArguments = decode(BalancesArguments);

export const getAccountBalances = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* balancesArguments(args);
  const ids = yield* count("accountIds", input.accountIds ?? [], 1, 200);
  const dates = yield* count("dates", input.dates ?? [], 1, 31);
  for (const [i, day] of dates.entries()) {
    yield* date(`dates[${i}].date`, day.date);
    if (day.boundary !== "start" && day.boundary !== "end") {
      return yield* fail(`dates[${i}].boundary: start or end`);
    }
  }
  const accounts = yield* call.accounts;
  const own = new Map<string, Entities.Account>();
  for (const id of ids) {
    if (id.startsWith("debt:")) {
      continue;
    }
    const account = accounts.get(id);
    if (account === undefined || account.type === "debt") {
      return yield* fail(`accountIds: unknown account ${id}`);
    }
    own.set(id, account);
  }
  const transactions = yield* transactionsOn(call, [...own.keys()]);
  const everyDebt = yield* debts(call);
  yield* call.prefetchRates([
    call.user.currency,
    ...ids.flatMap((id) => {
      const instrument = own.get(id)?.instrument ?? everyDebt.get(id)?.instrument;
      return instrument === undefined ? [] : [instrument];
    }),
  ]);
  const data = [];
  for (const id of ids) {
    const account = own.get(id);
    const known = everyDebt.get(id);
    if (account === undefined && known === undefined) {
      return yield* fail(`accountIds: unknown account ${id}`);
    }
    const instrument = account?.instrument ?? known?.instrument ?? 0;
    const balances = [];
    for (const day of dates) {
      const counted = (transaction: Entities.Transaction) =>
        transaction.date < day.date || (day.boundary === "end" && transaction.date === day.date);
      const balance =
        account === undefined
          ? // A counterparty without operations by that date owes nothing yet.
            ((yield* debts(call, day.date, day.boundary === "end")).get(id)?.balance ?? 0n)
          : add(
              // The sync engine's rule: a loan or deposit starts from nothing.
              account.type === "loan" || account.type === "deposit" ? 0n : account.startBalance,
              ...transactions
                .filter(counted)
                .flatMap((transaction) => [
                  transaction.incomeAccount === id ? transaction.income : 0n,
                  transaction.outcomeAccount === id ? -transaction.outcome : 0n,
                ]),
            );
      balances.push({
        date: day.date,
        boundary: day.boundary,
        balance,
        balanceInUserCurrency: yield* call.convert(
          balance,
          instrument,
          call.user.currency,
          day.date,
        ),
      });
    }
    data.push({ accountId: id, instrument: call.code(instrument), balances });
  }
  return { data, references: { userCurrency: call.code(call.user.currency) } };
});

// ---- upsert_accounts ----

const AccountItem = Schema.Struct({
  id: absent(Text),
  balance: optional(Schema.Unknown),
  name: absent(Text),
  type: absent(Text),
  instrument: absent(Text),
  openingAmount: absent(RawAmount),
  creditLimit: absent(RawAmount),
  inBalance: absent(Flag),
  isArchived: absent(Flag),
  isSavings: absent(Flag),
  institution: absent(Schema.Struct({ id: Schema.Number })),
  externalIds: absent(Texts),
  openingDate: absent(Text),
  term: absent(Text),
  interestRate: absent(Schema.Number),
  repaymentType: absent(Text),
  capitalization: absent(Flag),
  payoffPeriod: absent(Text),
});
type AccountItem = typeof AccountItem.Type;

const accountsArguments = decode(
  Schema.Struct({ requestId: absent(Text), accounts: absent(Schema.Array(AccountItem)) }),
);

const types = new Map([
  ["card", "ccard"],
  ["cash", "cash"],
  ["checking", "checking"],
  ["deposit", "deposit"],
  ["loan", "loan"],
  ["emoney", "emoney"],
]);
const units = new Map([
  ["D", "day"],
  ["M", "month"],
  ["Y", "year"],
]);
const termKeys = [
  "openingDate",
  "term",
  "interestRate",
  "repaymentType",
  "capitalization",
  "payoffPeriod",
] as const;

/** Lays one input item over an account: a field left out keeps its value, null clears it. */
const applyAccount = Effect.fnUntraced(function* (
  call: Call,
  path: string,
  item: AccountItem,
  stored: Entities.Account,
) {
  const account: Mutable<Entities.Account> = { ...stored };
  if (item.balance !== undefined) {
    return yield* fail(`${path}.balance: read-only`);
  }
  if (item.name !== undefined) {
    account.title = (item.name ?? "").trim();
    if (account.title === "") {
      return yield* fail(`${path}.name: must not be empty`);
    }
  }
  if (item.type !== undefined) {
    const type = types.get(item.type ?? "");
    if (type === undefined) {
      return yield* fail(
        `${path}.type: one of cash, card, checking, deposit, loan, emoney (debt accounts cannot be created or converted)`,
      );
    }
    account.type = type;
  }
  if (item.instrument !== undefined) {
    account.instrument = yield* call.instrument(item.instrument ?? "", `${path}.instrument`);
  }
  if (item.openingAmount !== undefined) {
    account.startBalance = yield* signedAmount(`${path}.openingAmount`, item.openingAmount);
  }
  if (item.creditLimit === null) {
    account.creditLimit = null;
  } else if (item.creditLimit !== undefined) {
    account.creditLimit = yield* signedAmount(`${path}.creditLimit`, item.creditLimit);
    if (account.creditLimit < 0n) {
      return yield* fail(`${path}.creditLimit: must not be negative`);
    }
  }
  if (item.inBalance !== undefined) {
    account.inBalance = item.inBalance ?? false;
  }
  if (item.isArchived !== undefined) {
    account.archive = item.isArchived ?? false;
  }
  if (item.isSavings !== undefined) {
    account.savings = item.isSavings;
  }
  if (item.institution === null) {
    account.company = null;
  } else if (item.institution !== undefined) {
    const { id } = item.institution;
    const company = (yield* call.companies).find((company) => company.id === id);
    // The flag must read as false: a company without one is not offered either.
    if (company?.deleted !== false) {
      return yield* fail(`${path}.institution: unknown institution ${id}`);
    }
    account.company = id;
  }
  if (item.externalIds !== undefined) {
    for (const id of item.externalIds ?? []) {
      const length = Array.from(id).length;
      if (length < 4 || length > 6) {
        return yield* fail(`${path}.externalIds: each must be the last 4-6 characters of a number`);
      }
    }
    account.syncID = item.externalIds;
  }
  if ((account.type === "cash" || account.type === "emoney") && account.company !== null) {
    return yield* fail(`${path}.institution: cash and emoney accounts have no institution`);
  }
  if (account.syncID !== null && account.syncID.length > 0 && account.company === null) {
    return yield* fail(`${path}.externalIds: need an institution`);
  }
  const loan = account.type === "loan";
  const deposit = account.type === "deposit";
  if (!loan && !deposit) {
    for (const key of termKeys) {
      if (item[key] !== undefined && item[key] !== null) {
        return yield* fail(`${path}.${key}: only for loan and deposit accounts`);
      }
    }
    return {
      ...account,
      startDate: null,
      endDateOffset: null,
      endDateOffsetInterval: null,
      percent: null,
      capitalization: null,
      payoffStep: null,
      payoffInterval: null,
    };
  }
  if (item.openingDate !== undefined) {
    account.startDate =
      item.openingDate === null ? null : yield* date(`${path}.openingDate`, item.openingDate);
  }
  if (item.term !== undefined) {
    account.endDateOffset = null;
    account.endDateOffsetInterval = null;
    if (item.term !== null) {
      const [, length, unit = ""] = /^P(\d+)([DMY])$/.exec(item.term) ?? [];
      if (length === undefined || (unit === "D" && !deposit)) {
        return yield* fail(`${path}.term: like P12M or P1Y (days, e.g. P90D, only for deposits)`);
      }
      if (Number(length) < 1) {
        return yield* fail(`${path}.term: must be positive`);
      }
      account.endDateOffset = Number(length);
      account.endDateOffsetInterval = units.get(unit) ?? null;
    }
  }
  if (item.interestRate !== undefined) {
    if (
      item.interestRate !== null &&
      !(item.interestRate >= 0 && Number.isFinite(item.interestRate))
    ) {
      return yield* fail(`${path}.interestRate: must be a non-negative number`);
    }
    account.percent = item.interestRate;
  }
  if (loan && item.repaymentType !== undefined) {
    const types = new Map([
      ["annuity", true],
      ["differentiated", false],
      ["", null],
    ]);
    const capitalization = types.get(item.repaymentType ?? "");
    if (capitalization === undefined) {
      return yield* fail(`${path}.repaymentType: annuity or differentiated`);
    }
    account.capitalization = capitalization;
  }
  if (loan && item.capitalization !== undefined && item.capitalization !== null) {
    return yield* fail(`${path}.capitalization: for deposits; loans use repaymentType`);
  }
  if (deposit && item.repaymentType !== undefined && item.repaymentType !== null) {
    return yield* fail(`${path}.repaymentType: for loans; deposits use capitalization`);
  }
  if (deposit && item.capitalization !== undefined) {
    account.capitalization = item.capitalization;
  }
  if (item.payoffPeriod !== undefined) {
    const payoff = item.payoffPeriod ?? "";
    if (payoff === "") {
      if (loan) {
        return yield* fail(`${path}.payoffPeriod: loans are paid monthly (P1M)`);
      }
      account.payoffStep = 0;
      account.payoffInterval = null;
    } else if (payoff === "P1M" || payoff === "P3M" || payoff === "P1Y") {
      if (loan && payoff !== "P1M") {
        return yield* fail(`${path}.payoffPeriod: loans are paid monthly (P1M)`);
      }
      account.payoffStep = Number(payoff.slice(1, 2));
      account.payoffInterval = units.get(payoff.slice(2)) ?? null;
    } else {
      return yield* fail(`${path}.payoffPeriod: P1M, P3M, P1Y or null`);
    }
  }
  if (account.payoffStep === null) {
    account.payoffStep = loan ? 1 : 0;
    if (loan) {
      account.payoffInterval = "month";
    }
  }
  const missing = [
    ...(account.startDate === null ? ["openingDate"] : []),
    ...(account.endDateOffset === null ? ["term"] : []),
    ...(account.percent === null ? ["interestRate"] : []),
    ...(account.capitalization === null ? [loan ? "repaymentType" : "capitalization"] : []),
    ...(account.startBalance === 0n && item.openingAmount === undefined ? ["openingAmount"] : []),
  ];
  if (missing.length > 0) {
    return yield* fail(`${path}: a ${account.type} needs ${missing.join(", ")}`);
  }
  return account;
});

export const upsertAccounts = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* accountsArguments(args);
  const items = yield* batch("accounts", input.accounts, true);
  const requestId = yield* creationRequest(
    input.requestId,
    items.filter((item) => item.id === undefined).length,
  );
  const results: Array<{ readonly status: string; readonly id: string }> = [];
  const written: Array<Entities.Account> = [];
  const accounts = yield* call.accounts;
  for (const [i, item] of items.entries()) {
    const path = `accounts[${i}]`;
    const id = item.id === undefined ? call.requestId(requestId, "account", i) : (item.id ?? "");
    const stored = accounts.get(id);
    if (item.id === undefined) {
      if (stored !== undefined || (yield* call.tombstoned("account", id))) {
        results.push({ status: stored !== undefined ? "already_exists" : "already_deleted", id });
        continue;
      }
      for (const key of ["name", "type", "instrument"] as const) {
        if (item[key] === undefined) {
          return yield* fail(`${path}.${key}: required to create an account`);
        }
      }
    } else if (stored === undefined || stored.type === "debt") {
      return yield* fail(`${path}.id: unknown account ${id}`);
    }
    // ZenMoney's defaults for an account made through MCP are not known; ours are a client's.
    const base = stored ?? { ...Entities.newAccount, id, user: call.space, inBalance: true };
    written.push({ ...(yield* applyAccount(call, path, item, base)), changed: call.now });
    results.push({ status: stored === undefined ? "created" : "updated", id });
  }
  yield* call.push({ account: written });
  const after = yield* call.accounts;
  const institutions = yield* institutionsOf(call, after.values());
  return {
    results: results.map((result) => {
      const account = after.get(result.id);
      return account === undefined
        ? result
        : { ...result, account: accountOut(call, account, institutions) };
    }),
  };
});

// ---- delete: accountIds ----

/**
 * Deletes accounts as the app does: the server drops the account's own income and expense, turns
 * a transfer with another account into that account's income or expense, and stops the plans on
 * it. The debt accounts are virtual and cannot be deleted.
 */
export const deleteAccounts = Effect.fnUntraced(function* (call: Call, ids: ReadonlyArray<string>) {
  const results = [];
  const deletion = [];
  const accounts = yield* call.accounts;
  for (const [i, id] of ids.entries()) {
    const account = accounts.get(id);
    if (account === undefined || account.type === "debt") {
      if (account === undefined && (yield* call.tombstoned("account", id))) {
        results.push({ id, status: "already_deleted" });
        continue;
      }
      return yield* fail(`accountIds[${i}]: unknown account ${id}`);
    }
    deletion.push({ object: "account", id });
    results.push({ id, status: "deleted" });
  }
  yield* call.push({ deletion });
  return results;
});

// ---- get_instrument_rates ----

const ratesArguments = decode(Schema.Struct({ dates: absent(Texts), instruments: absent(Texts) }));

export const getInstrumentRates = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* ratesArguments(args);
  const dates = yield* count("dates", input.dates ?? [], 1, 31);
  const codes = yield* count("instruments", input.instruments ?? [], 1, 200);
  const instruments = yield* Effect.forEach(codes, (code, i) =>
    call.instrument(code, `instruments[${i}]`),
  );
  yield* call.prefetchRates(instruments);
  const data = [];
  for (const [i, day] of dates.toSorted(compare).entries()) {
    yield* date(`dates[${i}]`, day);
    for (const instrument of instruments) {
      data.push({
        date: day,
        instrument: call.code(instrument),
        rate: (yield* call.rate(instrument, day)) ?? null,
      });
    }
  }
  return { data, references: { base: "RUB" } };
});
