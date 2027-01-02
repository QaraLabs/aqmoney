// Transactions: list_transactions, upsert_transactions, delete_transactions and
// get_transaction_receipts, and what scheduled payments share with them: the money sides, the
// filters and the references of a page.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type * as Money from "@aqmoney/engine/money/Money.ts";
import * as Entities from "@aqmoney/engine/sync/entities.ts";
import { debtId, typeName } from "./accounts.ts";
import {
  addDays,
  absent,
  amount,
  batch,
  count,
  creationRequest,
  date,
  decode,
  fail,
  filter,
  Flag,
  pageOf,
  paging,
  RawAmount,
  Text,
  Texts,
} from "./arguments.ts";
import type { Page } from "./arguments.ts";
import { kinds } from "./Ledger.ts";
import type { Call } from "./Ledger.ts";
import { compare, normalize } from "./text.ts";

import type * as Json from "@aqmoney/engine/json/Json.ts";

// ---- money sides ----

/** The money sides and labels a transaction, a schedule and a scheduled payment share. */
export type Legs = Pick<
  Entities.Reminder,
  | "income"
  | "outcome"
  | "incomeAccount"
  | "outcomeAccount"
  | "incomeInstrument"
  | "outcomeInstrument"
  | "tag"
  | "merchant"
  | "payee"
  | "comment"
>;

export const legsOf = (source: Legs): Legs => ({
  income: source.income,
  outcome: source.outcome,
  incomeAccount: source.incomeAccount,
  outcomeAccount: source.outcomeAccount,
  incomeInstrument: source.incomeInstrument,
  outcomeInstrument: source.outcomeInstrument,
  tag: source.tag,
  merchant: source.merchant,
  payee: source.payee,
  comment: source.comment,
});

/**
 * Two accounts make a transfer, debts included; otherwise it is income when only income is set.
 * An operation without amounts is an expense.
 */
export const typeOf = (legs: Legs): "transfer" | "income" | "expense" =>
  (legs.incomeAccount ?? "") !== (legs.outcomeAccount ?? "")
    ? "transfer"
    : legs.income > 0n && legs.outcome === 0n
      ? "income"
      : "expense";

const onDebt = (call: Call, legs: Legs): boolean =>
  call.debt !== undefined &&
  (legs.incomeAccount === call.debt.id || legs.outcomeAccount === call.debt.id);

/** The amounts in the currency a payment was made in, when that is not the account's. */
type Original = Pick<
  Entities.Transaction,
  "opIncome" | "opOutcome" | "opIncomeInstrument" | "opOutcomeInstrument"
>;

const noOriginal: Original = {
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
};

interface SideOut {
  readonly amount: Money.Money;
  readonly accountId?: string;
  readonly account?: { readonly type: "debt"; readonly merchantId: string | null };
  readonly instrument: string;
  readonly originalAmount: Money.Money | null;
  readonly originalInstrument: string | null;
}

/** What every listed operation shows of its money and labels. */
const operationOut = (call: Call, legs: Legs, original: Original = noOriginal) => {
  const type = typeOf(legs);
  const side = (
    account: string | null,
    amount: Money.Money,
    instrument: number,
    other: number,
    originalAmount: Money.Money | null,
    originalInstrument: number | null,
  ): SideOut => {
    const debt = account !== null && account === call.debt?.id;
    const converted =
      originalAmount !== null && originalAmount !== 0n && originalInstrument !== null;
    return {
      amount,
      ...(debt
        ? { account: { type: "debt", merchantId: legs.merchant } }
        : account !== null && { accountId: account }),
      // A debt side shows the own side's currency: a debt amount equals it.
      instrument: call.code(debt ? other : instrument),
      originalAmount: converted ? originalAmount : null,
      originalInstrument: converted ? call.code(originalInstrument) : null,
    };
  };
  return {
    type,
    income:
      type === "expense"
        ? null
        : side(
            legs.incomeAccount,
            legs.income,
            legs.incomeInstrument,
            legs.outcomeInstrument,
            original.opIncome,
            original.opIncomeInstrument,
          ),
    expense:
      type === "income"
        ? null
        : side(
            legs.outcomeAccount,
            legs.outcome,
            legs.outcomeInstrument,
            legs.incomeInstrument,
            original.opOutcome,
            original.opOutcomeInstrument,
          ),
    // The first tag is the category, the rest are tags.
    categoryId: legs.tag?.[0] ?? null,
    tagIds: legs.tag?.slice(1) ?? [],
    merchantId: legs.merchant,
    payee: legs.payee,
    comment: legs.comment,
  };
};
export { operationOut };

type OperationOut = ReturnType<typeof operationOut>;

const SideItem = Schema.Struct({
  amount: absent(RawAmount),
  accountId: absent(Text),
  account: absent(Schema.Struct({ type: absent(Text), merchantId: absent(Text) })),
  originalAmount: absent(RawAmount),
  originalInstrument: absent(Text),
  // What a listed side shows; accepted back, never written.
  instrument: absent(Text),
});

/** The fields transactions, schedules and scheduled payments are written with. */
export const operationFields = {
  income: absent(SideItem),
  expense: absent(SideItem),
  categoryId: absent(Text),
  tagIds: absent(Texts),
  merchantId: absent(Text),
  payee: absent(Text),
  comment: absent(Text),
};
const OperationItem = Schema.Struct(operationFields);
type OperationItem = typeof OperationItem.Type;

/** One money side as it was asked for. */
interface SideIn {
  readonly amount: Money.Money;
  /** The own account, or the debt account for a debt side. */
  readonly account: string;
  readonly instrument: number;
  readonly debt: boolean;
  /** The debt's counterparty. */
  readonly merchant: string | null;
  readonly originalAmount: Money.Money | null;
  readonly originalInstrument: number | null;
}

const parseSide = Effect.fnUntraced(function* (
  call: Call,
  path: string,
  item: typeof SideItem.Type | null | undefined,
) {
  if (item === null || item === undefined) {
    return undefined;
  }
  if (item.amount === undefined) {
    return yield* fail(`${path}.amount: required`);
  }
  const value = yield* amount(`${path}.amount`, item.amount);
  if ((item.accountId === undefined) === (item.account === undefined)) {
    return yield* fail(`${path}: give either accountId or account:{type:"debt", merchantId}`);
  }
  let account = call.debt;
  let merchant: string | null = null;
  if (item.accountId !== undefined) {
    const id = item.accountId ?? "";
    account = (yield* call.accounts).get(id);
    if (account === undefined || account.type === "debt") {
      return yield* fail(`${path}.accountId: unknown account ${id}`);
    }
    const own = call.code(account.instrument);
    if (
      item.instrument !== undefined &&
      (item.instrument ?? "").toUpperCase() !== own.toUpperCase()
    ) {
      return yield* fail(
        `${path}.instrument: the account's currency is ${own}; use originalAmount/originalInstrument for another currency`,
      );
    }
  } else {
    if (item.account?.type !== "debt") {
      return yield* fail(`${path}.account: must be {type:"debt", merchantId}`);
    }
    merchant = item.account.merchantId ?? null;
    if (merchant !== null && !(yield* call.merchants).has(merchant)) {
      return yield* fail(`${path}.account.merchantId: unknown merchant ${merchant}`);
    }
    if (account === undefined) {
      return yield* fail(`${path.slice(0, path.lastIndexOf("."))}: the user has no debt account`);
    }
  }
  const original = item.originalAmount ?? null;
  const currency = item.originalInstrument ?? null;
  if ((original === null) !== (currency === null)) {
    return yield* fail(`${path}: originalAmount and originalInstrument must be set together`);
  }
  const side: SideIn = {
    amount: value,
    account: account.id,
    instrument: account.instrument,
    debt: item.accountId === undefined,
    merchant,
    originalAmount: original === null ? null : yield* amount(`${path}.originalAmount`, original),
    originalInstrument:
      currency === null ? null : yield* call.instrument(currency, `${path}.originalInstrument`),
  };
  return side;
});

/** The money sides in the protocol's form. */
interface Sides extends Original {
  readonly legs: Pick<
    Legs,
    | "income"
    | "outcome"
    | "incomeAccount"
    | "outcomeAccount"
    | "incomeInstrument"
    | "outcomeInstrument"
  >;
  /** The counterparty, for a debt operation. */
  readonly debt?: { readonly merchant: string | null };
}

const resolveSides = Effect.fnUntraced(function* (
  path: string,
  income: SideIn | undefined,
  expense: SideIn | undefined,
) {
  if (income !== undefined && expense !== undefined) {
    if (income.debt && expense.debt) {
      return yield* fail(`${path}: a debt side needs an own account on the other side`);
    }
    if ((income.debt || expense.debt) && income.amount !== expense.amount) {
      return yield* fail(`${path}: debt operations need equal income and expense amounts`);
    }
    if (income.account === expense.account) {
      return yield* fail(`${path}: income and expense on the same account; give one side`);
    }
  } else if (income?.debt === true) {
    return yield* fail(`${path}.income: a debt side needs an own account on the expense side`);
  } else if (expense?.debt === true) {
    return yield* fail(`${path}.expense: a debt side needs an own account on the income side`);
  }
  // One side alone has its account on both.
  const [into, from] = [income ?? expense, expense ?? income];
  if (into === undefined || from === undefined) {
    return yield* fail(`${path}: needs income or expense`);
  }
  const counterparty =
    income?.debt === true ? income : expense?.debt === true ? expense : undefined;
  const sides: Sides = {
    legs: {
      income: income?.amount ?? 0n,
      outcome: expense?.amount ?? 0n,
      incomeAccount: into.account,
      outcomeAccount: from.account,
      incomeInstrument: into.instrument,
      outcomeInstrument: from.instrument,
    },
    opIncome: income?.originalAmount ?? null,
    opOutcome: expense?.originalAmount ?? null,
    opIncomeInstrument: income?.originalInstrument ?? null,
    opOutcomeInstrument: expense?.originalInstrument ?? null,
    ...(counterparty !== undefined && { debt: { merchant: counterparty.merchant } }),
  };
  return sides;
});

/** The tag list after `categoryId` and `tagIds`: categoryId null clears them all. */
const applyTags = Effect.fnUntraced(function* (
  call: Call,
  path: string,
  item: OperationItem,
  tag: Legs["tag"],
) {
  if (item.categoryId === undefined && item.tagIds === undefined) {
    return tag;
  }
  const known = yield* call.tags;
  let category = item.categoryId === undefined ? tag?.[0] : (item.categoryId ?? undefined);
  if (item.categoryId !== undefined && category !== undefined && !known.has(category)) {
    return yield* fail(`${path}.categoryId: unknown category ${category}`);
  }
  if (category === "") {
    category = undefined;
  }
  const extra =
    item.tagIds !== undefined
      ? (item.tagIds ?? [])
      : item.categoryId === null
        ? []
        : (tag?.slice(1) ?? []);
  if (item.tagIds !== undefined) {
    for (const id of extra) {
      if (!known.has(id)) {
        return yield* fail(`${path}.tagIds: unknown tag ${id}`);
      }
    }
  }
  if (category === undefined) {
    if (extra.length > 0) {
      return yield* fail(`${path}.tagIds: need a categoryId`);
    }
    return null;
  }
  return [category, ...extra];
});

/**
 * Lays the fields transactions and scheduled payments share over `legs`: the money sides, the
 * category and tags, the merchant, the payee and the comment. Either money side replaces both;
 * the sides are returned when they were replaced.
 */
export const applyOperation = Effect.fnUntraced(function* (
  call: Call,
  path: string,
  item: OperationItem,
  legs: Legs,
  create: boolean,
) {
  let sides: Sides | undefined;
  if (item.income !== undefined || item.expense !== undefined) {
    sides = yield* resolveSides(
      path,
      yield* parseSide(call, `${path}.income`, item.income),
      yield* parseSide(call, `${path}.expense`, item.expense),
    );
  } else if (create) {
    return yield* fail(`${path}: needs income or expense`);
  }
  let merchant = legs.merchant;
  if (item.merchantId !== undefined) {
    merchant = item.merchantId;
    if (merchant !== null && !(yield* call.merchants).has(merchant)) {
      return yield* fail(`${path}.merchantId: unknown merchant ${merchant}`);
    }
  }
  if (sides?.debt !== undefined) {
    if (item.merchantId !== undefined && (merchant ?? "") !== (sides.debt.merchant ?? "")) {
      return yield* fail(`${path}.merchantId: differs from the debt counterparty`);
    }
    merchant = sides.debt.merchant;
  }
  let payee = item.payee === undefined ? legs.payee : item.payee;
  if (sides?.debt !== undefined && merchant !== null && (payee ?? "").trim() === "") {
    // The sync engine refuses a debt without a payee; the counterparty's name is one.
    payee = (yield* call.merchants).get(merchant)?.title ?? null;
  }
  const applied: Legs = {
    ...legs,
    ...sides?.legs,
    tag: yield* applyTags(call, path, item, legs.tag),
    merchant,
    payee,
    comment: item.comment === undefined ? legs.comment : item.comment,
  };
  // A transfer between own accounts carries no category, tags or merchant.
  const plain = typeOf(applied) === "transfer" && !onDebt(call, applied);
  return { legs: plain ? { ...applied, tag: null, merchant: null } : applied, sides };
});

// ---- filters ----

const Range = Schema.Struct({
  from: absent(RawAmount),
  toExclusive: absent(RawAmount),
  equalTo: absent(RawAmount),
});

/** The filters list_transactions and list_scheduled_transactions share. */
export const filterFields = {
  from: absent(Text),
  to: absent(Text),
  accountIds: absent(Texts),
  types: absent(Texts),
  merchantIds: absent(Texts),
  categoryIds: absent(Texts),
  tagIds: absent(Texts),
  comments: absent(Texts),
  incomeAmount: absent(Range),
  expenseAmount: absent(Range),
  order: absent(Text),
  limit: absent(Schema.Int),
  cursor: absent(Text),
};
const FilterItem = Schema.Struct(filterFields);

interface AmountRange {
  readonly from: Money.Money | undefined;
  readonly to: Money.Money | undefined;
  readonly equal: Money.Money | undefined;
}

export interface Filter {
  readonly from: string | undefined;
  readonly to: string | undefined;
  readonly accountIds: ReadonlyArray<string> | undefined;
  readonly types: ReadonlyArray<string> | undefined;
  readonly merchantIds: ReadonlyArray<string> | undefined;
  readonly categoryIds: ReadonlyArray<string> | undefined;
  readonly tagIds: ReadonlyArray<string> | undefined;
  readonly comments: ReadonlyArray<string> | undefined;
  readonly income: AmountRange | undefined;
  readonly expense: AmountRange | undefined;
  readonly ascending: boolean;
  readonly page: Page;
}

const parseRange = Effect.fnUntraced(function* (
  name: string,
  range: typeof Range.Type | null | undefined,
) {
  if (range === null || range === undefined) {
    return undefined;
  }
  const bound = (key: string, raw: RawAmount | null | undefined) =>
    raw === null || raw === undefined ? Effect.succeed(undefined) : amount(`${name}.${key}`, raw);
  const parsed: AmountRange = {
    from: yield* bound("from", range.from),
    to: yield* bound("toExclusive", range.toExclusive),
    equal: yield* bound("equalTo", range.equalTo),
  };
  return parsed;
});

const day = (field: string, value: string | null | undefined) =>
  value === null || value === undefined ? Effect.succeed(undefined) : date(field, value);

export const parseFilter = Effect.fnUntraced(function* (input: typeof FilterItem.Type) {
  const from = yield* day("from", input.from);
  const to = yield* day("to", input.to);
  const accountIds = yield* filter("accountIds", input.accountIds);
  const types = yield* filter("types", input.types);
  const merchantIds = yield* filter("merchantIds", input.merchantIds);
  const categoryIds = yield* filter("categoryIds", input.categoryIds);
  const tagIds = yield* filter("tagIds", input.tagIds);
  const comments = yield* filter("comments", input.comments);
  if (types?.some((type) => type !== "income" && type !== "expense" && type !== "transfer")) {
    return yield* fail("types: income, expense or transfer");
  }
  const order = input.order ?? "";
  if (order !== "" && order !== "asc" && order !== "desc") {
    return yield* fail("order: asc or desc");
  }
  const parsed: Filter = {
    from,
    to,
    accountIds,
    types,
    merchantIds,
    categoryIds,
    tagIds,
    comments,
    income: yield* parseRange("incomeAmount", input.incomeAmount),
    expense: yield* parseRange("expenseAmount", input.expenseAmount),
    ascending: order === "asc",
    page: yield* paging(input.limit, input.cursor),
  };
  return parsed;
});

const inRange = (range: AmountRange | undefined, side: SideOut | null): boolean =>
  range === undefined ||
  (side !== null &&
    (range.from === undefined || side.amount >= range.from) &&
    (range.to === undefined || side.amount < range.to) &&
    (range.equal === undefined || side.amount === range.equal));

const within = (list: ReadonlyArray<string> | undefined, value: string | null): boolean =>
  list === undefined || (value !== null && list.includes(value));

/** Whether an operation passes the filters that are not its dates. */
export const passes = (filter: Filter, legs: Legs, out: OperationOut): boolean => {
  const accounts = [
    legs.incomeAccount,
    legs.outcomeAccount,
    // The virtual debt account of list_accounts the operation belongs to.
    ...[out.income, out.expense].flatMap((side) =>
      side?.account === undefined ? [] : [debtId(side.instrument, legs.merchant, legs.payee)],
    ),
  ];
  const comment = normalize(legs.comment ?? "");
  return (
    within(filter.types, out.type) &&
    (filter.accountIds === undefined || accounts.some((id) => within(filter.accountIds, id))) &&
    within(filter.merchantIds, legs.merchant) &&
    within(filter.categoryIds, out.categoryId) &&
    (filter.tagIds === undefined || out.tagIds.some((id) => within(filter.tagIds, id))) &&
    (filter.comments === undefined ||
      filter.comments.some((text) => comment.includes(normalize(text)))) &&
    inRange(filter.income, out.income) &&
    inRange(filter.expense, out.expense)
  );
};

/** The accounts, categories and merchants a page of operations mentions, by id. */
export const references = Effect.fnUntraced(function* (
  call: Call,
  operations: ReadonlyArray<OperationOut>,
) {
  const [known, tags, saved] = [yield* call.accounts, yield* call.tags, yield* call.merchants];
  const accounts = new Map<string, Json.Members>();
  const categories = new Map<string, Json.Members>();
  const merchants = new Map<string, Json.Members>();
  for (const operation of operations) {
    for (const side of [operation.income, operation.expense]) {
      const account = known.get(side?.accountId ?? "");
      if (account !== undefined) {
        accounts.set(account.id, {
          name: account.title,
          type: typeName(account.type),
          instrument: call.code(account.instrument),
        });
      }
    }
    for (const id of [...operation.tagIds, operation.categoryId ?? ""]) {
      const tag = tags.get(id);
      if (tag !== undefined) {
        categories.set(tag.id, { name: tag.title, parentId: tag.parent });
      }
    }
    const merchant = saved.get(operation.merchantId ?? "");
    if (merchant !== undefined) {
      merchants.set(merchant.id, { name: merchant.title });
    }
  }
  return {
    accounts: Object.fromEntries(accounts),
    categories: Object.fromEntries(categories),
    merchants: Object.fromEntries(merchants),
  };
});

// ---- list_transactions ----

const transactionOut = (call: Call, transaction: Entities.Transaction) => {
  const { type, income, expense, categoryId, tagIds, merchantId, payee, comment } = operationOut(
    call,
    transaction,
    transaction,
  );
  return {
    id: transaction.id,
    date: transaction.date,
    type,
    income,
    expense,
    categoryId,
    tagIds,
    merchantId,
    payee,
    originalPayee: transaction.originalPayee === payee ? null : transaction.originalPayee,
    comment,
    isReviewed: transaction.viewed,
    hasReceipt: (transaction.qrCode ?? "") !== "",
    hold: transaction.hold,
    scheduledTransactionId: transaction.reminderMarker,
  };
};

/** What a listed transaction can be cut down to; its id always stays. */
const listedFields = Schema.Literals([
  "date",
  "type",
  "income",
  "expense",
  "categoryId",
  "tagIds",
  "merchantId",
  "payee",
  "originalPayee",
  "comment",
  "isReviewed",
  "hasReceipt",
  "hold",
  "scheduledTransactionId",
]);

const listArguments = decode(
  Schema.Struct({
    ...filterFields,
    isReviewed: absent(Flag),
    hasReceipt: absent(Flag),
    hasCategory: absent(Flag),
    fields: absent(Schema.Array(listedFields)),
    includeReferences: absent(Flag),
  }),
);

export const listTransactions = Effect.fnUntraced(function* (
  call: Call,
  args: unknown,
  compact: boolean,
) {
  const input = yield* listArguments(args);
  const filter = yield* parseFilter(compact ? { ...input, limit: input.limit ?? 20 } : input);
  const reviewed = input.isReviewed ?? undefined;
  const receipt = input.hasReceipt ?? undefined;
  const categorized = input.hasCategory ?? undefined;
  // isReviewed false: unreviewed and changed since midnight seven days ago at UTC-12, as
  // ZenMoney's description of the tool says.
  const cutoff = (Math.floor((call.now - 12 * 3600) / 86_400) - 7) * 86_400 + 12 * 3600;
  const found = (yield* call.dated(kinds.transaction, filter.from, filter.to))
    .filter(
      (transaction) =>
        !transaction.deleted &&
        (reviewed === undefined ||
          (reviewed === transaction.viewed && (reviewed || transaction.changed >= cutoff))),
    )
    .map((transaction) => ({ legs: transaction, out: transactionOut(call, transaction) }))
    .filter(
      ({ legs, out }) =>
        passes(filter, legs, out) &&
        (receipt === undefined || receipt === out.hasReceipt) &&
        (categorized === undefined || categorized === (out.categoryId !== null)),
    )
    // Newest first.
    .sort(
      (a, b) =>
        compare(b.legs.date, a.legs.date) ||
        b.legs.created - a.legs.created ||
        compare(b.legs.id, a.legs.id),
    )
    .map(({ out }) => out);
  const { rows, nextCursor } = pageOf(filter.ascending ? found.reverse() : found, filter.page);
  const kept = input.fields && new Set<string>(["id", ...input.fields]);
  const data = kept
    ? rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => kept.has(key))))
    : rows;
  return {
    data,
    references: (input.includeReferences ?? !compact) ? yield* references(call, rows) : undefined,
    nextCursor,
  };
});

// ---- upsert_transactions ----

const TransactionItem = Schema.Struct({
  id: absent(Text),
  date: absent(Text),
  ...operationFields,
  originalPayee: absent(Text),
  qrCode: absent(Text),
  isReviewed: absent(Flag),
  scheduledTransactionId: absent(Text),
});

const upsertArguments = decode(
  Schema.Struct({ requestId: absent(Text), transactions: absent(Schema.Array(TransactionItem)) }),
);

/** The saved merchant whose normalised name is this text. */
export const merchantByName = Effect.fnUntraced(function* (call: Call, name: string) {
  const wanted = normalize(name);
  if (wanted === "") {
    return undefined;
  }
  return [...(yield* call.merchants).values()].find(
    (merchant) => normalize(merchant.title) === wanted,
  );
});

export const upsertTransactions = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* upsertArguments(args);
  const items = yield* batch("transactions", input.transactions, true);
  const requestId = yield* creationRequest(
    input.requestId,
    items.filter((item) => item.id === undefined).length,
  );
  const results: Array<{ readonly status: string; readonly id: string }> = [];
  const written: Array<Entities.Transaction> = [];
  for (const [i, item] of items.entries()) {
    const path = `transactions[${i}]`;
    const create = item.id === undefined;
    const id = create ? call.requestId(requestId, "transaction", i) : (item.id ?? "");
    const stored = yield* call.get(kinds.transaction, id);
    if (create) {
      if (stored !== undefined || (yield* call.tombstoned("transaction", id))) {
        const exists = stored !== undefined && !stored.deleted;
        results.push({ status: exists ? "already_exists" : "already_deleted", id });
        continue;
      }
      if (item.date === undefined) {
        return yield* fail(`${path}.date: required to create a transaction`);
      }
    } else {
      if (stored === undefined) {
        return yield* fail(`${path}.id: unknown transaction ${id}`);
      }
      if (stored.deleted) {
        return yield* fail(`${path}.id: transaction ${id} is deleted`);
      }
      if (item.originalPayee !== undefined) {
        return yield* fail(`${path}.originalPayee: can only be set on create`);
      }
    }
    // Whether ZenMoney marks a transaction made through MCP reviewed is not known; ours starts
    // unreviewed.
    const base = stored ?? {
      ...Entities.newTransaction,
      id,
      user: call.space,
      created: call.now,
      viewed: false,
      originalPayee: item.originalPayee ?? null,
    };
    const { legs, sides } = yield* applyOperation(call, path, item, legsOf(base), create);
    let { merchant, payee } = legs;
    if (create && item.merchantId === undefined && typeOf(legs) !== "transfer") {
      // A saved merchant whose name is the payee's text is linked; none is ever created.
      const named = yield* merchantByName(call, base.originalPayee || (payee ?? ""));
      if (named !== undefined) {
        [merchant, payee] = [named.id, payee ?? named.title];
      }
    }
    const marker = item.scheduledTransactionId;
    if (
      marker !== undefined &&
      marker !== null &&
      (yield* call.get(kinds.reminderMarker, marker)) === undefined
    ) {
      return yield* fail(`${path}.scheduledTransactionId: unknown scheduled transaction ${marker}`);
    }
    const on = item.date === undefined ? base.date : yield* date(`${path}.date`, item.date ?? "");
    // `today` is UTC and the reader may already be a day ahead of it, so one day passes.
    if (item.date !== undefined && on > addDays(call.today, 1)) {
      return yield* fail(
        `${path}.date: ${on} is in the future; plan it with upsert_scheduled_transactions`,
      );
    }
    const qrCode =
      item.qrCode === undefined
        ? base.qrCode
        : item.qrCode === null || item.qrCode.trim() === ""
          ? null
          : item.qrCode.trim();
    written.push({
      ...base,
      ...legs,
      merchant,
      payee,
      ...(sides !== undefined && {
        opIncome: sides.opIncome,
        opOutcome: sides.opOutcome,
        opIncomeInstrument: sides.opIncomeInstrument,
        opOutcomeInstrument: sides.opOutcomeInstrument,
      }),
      date: on,
      qrCode,
      // An update marks the transaction reviewed unless it says otherwise.
      viewed: item.isReviewed === undefined ? !create : (item.isReviewed ?? false),
      reminderMarker: marker === undefined ? base.reminderMarker : marker,
      changed: call.now,
    });
    results.push({ status: create ? "created" : "updated", id });
  }
  yield* call.push({ transaction: written });
  return {
    results: yield* Effect.forEach(
      results,
      Effect.fnUntraced(function* (result) {
        const transaction = yield* call.get(kinds.transaction, result.id);
        return transaction === undefined || transaction.deleted
          ? result
          : { ...result, transaction: transactionOut(call, transaction) };
      }),
    ),
  };
});

// ---- delete_transactions ----

const idsArguments = decode(Schema.Struct({ transactionIds: absent(Texts) }));

export const deleteTransactions = Effect.fnUntraced(function* (
  call: Call,
  ids: ReadonlyArray<string>,
) {
  const results = [];
  const deletion = [];
  for (const [i, id] of ids.entries()) {
    const transaction = yield* call.get(kinds.transaction, id);
    if (transaction === undefined && !(yield* call.tombstoned("transaction", id))) {
      return yield* fail(`transactionIds[${i}]: unknown transaction ${id}`);
    }
    const live = transaction !== undefined && !transaction.deleted;
    if (live) {
      deletion.push({ object: "transaction", id });
    }
    results.push({ id, status: live ? "deleted" : "already_deleted" });
  }
  yield* call.push({ deletion });
  return results;
});

// ---- get_transaction_receipts ----

export const getTransactionReceipts = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* idsArguments(args);
  const ids = yield* count("transactionIds", input.transactionIds ?? [], 1, 100);
  const receipts = [];
  const notFound = [];
  for (const id of ids) {
    const transaction = yield* call.get(kinds.transaction, id);
    const qrCode =
      transaction === undefined || transaction.deleted ? "" : (transaction.qrCode ?? "");
    // There is no receipt store: only the fiscal QR code saved on the transaction is returned.
    if (qrCode === "") {
      notFound.push(id);
    } else {
      receipts.push({ transactionId: id, qrCode, items: null });
    }
  }
  return { receipts, notFound };
});
