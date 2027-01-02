// The monthly report and its budgets: get_monthly_report and upsert_monthly_report_budgets.
//
// ZenMoney's row layout is not known. Ours, per month: the sections "income", "expense" and
// "transfers", then "net". A category row is "<section>:<categoryId>" under its parent category
// or its section, "<section>:none" holds what has no category, and a transfer row is
// "transfers:<group>" for debts, loans, deposits and the other accounts outside the balance.
// Every row's numbers include its child rows.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type * as Money from "@aqmoney/engine/money/Money.ts";
import * as Entities from "@aqmoney/engine/sync/entities.ts";
import { totalBudgetTag } from "@aqmoney/engine/sync/Sync.ts";
import {
  absent,
  add,
  addDays,
  batch,
  dayOfMonth,
  decode,
  fail,
  Flag,
  RawAmount,
  signedAmount,
  Text,
} from "./arguments.ts";
import type { ToolError } from "./arguments.ts";
import { kinds } from "./Ledger.ts";
import type { Call } from "./Ledger.ts";
import { compare, normalize } from "./text.ts";
import { typeOf } from "./transactions.ts";
import type { Legs } from "./transactions.ts";

interface Row {
  readonly rowId: string;
  readonly parentRowId: string | null;
  readonly kind: "section" | "category" | "uncategorized" | "accountGroup" | "total";
  readonly name: string;
  readonly categoryId?: string;
  readonly budget: Money.Money | null;
  readonly budgetLocked?: boolean;
  /** Left out when 0. */
  readonly planned?: Money.Money;
  readonly fact: Money.Money;
  /** Left out when it equals `fact`. */
  readonly factWithRefund?: Money.Money;
}

/** What a row adds up: the plan, the fact, and the refunds the fact is shown without. */
interface Sums {
  readonly planned: Money.Money;
  readonly fact: Money.Money;
  readonly refund: Money.Money;
}

const nothing: Sums = { planned: 0n, fact: 0n, refund: 0n };

const plus = (a: Sums, b: Sums): Sums => ({
  planned: add(a.planned, b.planned),
  fact: add(a.fact, b.fact),
  refund: add(a.refund, b.refund),
});

/** A month as a count of months, so months compare and add. */
const month = (field: string, text: string): Effect.Effect<number, ToolError> =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(text)
    ? Effect.succeed(Number(text.slice(0, 4)) * 12 + Number(text.slice(5)) - 1)
    : Effect.fail(fail(`${field}: must be YYYY-MM`));

/** The day a financial month starts on; a day the month lacks is its last. */
const startOf = (months: number, day: number): string => dayOfMonth(0, months + 1, day);

const transferGroups = [
  { id: "debts", name: "Debts" },
  { id: "loans", name: "Loans" },
  { id: "deposits", name: "Deposits" },
  { id: "other", name: "Accounts outside the balance" },
];

/** The row tree of one month, from what its operations added up to by row. */
const monthRows = (
  leaves: ReadonlyMap<string, Sums>,
  tags: ReadonlyMap<string, Entities.Tag>,
  budgets: ReadonlyMap<string, Entities.Budget>,
  budgetDate: string,
): ReadonlyArray<Row> => {
  const row = (
    rowId: string,
    parentRowId: string | null,
    kind: Row["kind"],
    name: string,
    sums: Sums,
    more?: Pick<Row, "categoryId" | "budget" | "budgetLocked">,
  ): Row => ({
    rowId,
    parentRowId,
    kind,
    name,
    budget: null,
    ...more,
    ...(sums.planned !== 0n && { planned: sums.planned }),
    fact: sums.fact,
    ...(sums.refund !== 0n && { factWithRefund: sums.fact - sums.refund }),
  });
  const total = (rows: ReadonlyArray<Row>): Sums =>
    rows.reduce(
      (sum, each) =>
        plus(sum, {
          planned: each.planned ?? 0n,
          fact: each.fact,
          refund: each.fact - (each.factWithRefund ?? each.fact),
        }),
      nothing,
    );
  const byTitle = (a: string, b: string) =>
    compare(normalize(tags.get(a)?.title ?? ""), normalize(tags.get(b)?.title ?? "")) ||
    compare(a, b);
  const out: Array<Row> = [];
  const totals = (["income", "expense"] as const).map((section) => {
    const income = section === "income";
    /** A category's budget of this section; one of 0 is no budget. */
    const budgetOf = (tag: string, fallback: Money.Money | null) => {
      const budget = budgets.get(`${tag}#${budgetDate}`);
      const amount = budget === undefined ? 0n : income ? budget.income : budget.outcome;
      return amount === 0n || budget === undefined
        ? { budget: fallback }
        : { budget: amount, budgetLocked: income ? budget.incomeLock : budget.outcomeLock };
    };
    // Every category with numbers or a budget, under its parent.
    const children = new Map<string, Set<string>>();
    const roots = new Set<string>();
    const touch = (id: string) => {
      const parent = tags.get(id)?.parent ?? null;
      if (!tags.has(id)) {
        return;
      }
      const root = parent !== null && tags.has(parent) ? parent : id;
      roots.add(root);
      if (root !== id) {
        children.set(root, (children.get(root) ?? new Set()).add(id));
      }
    };
    for (const leaf of leaves.keys()) {
      if (leaf.startsWith(`${section}:`) && leaf !== `${section}:none`) {
        touch(leaf.slice(section.length + 1));
      }
    }
    for (const budget of budgets.values()) {
      if (
        budget.date === budgetDate &&
        budget.tag !== null &&
        budget.tag !== totalBudgetTag &&
        (income ? budget.income : budget.outcome) !== 0n
      ) {
        touch(budget.tag);
      }
    }
    const sum = (budgeted: ReadonlyArray<Row>): Money.Money | null =>
      budgeted.some((each) => each.budget !== null)
        ? add(...budgeted.map((each) => each.budget ?? 0n))
        : null;
    const sectionRows: Array<Row> = [];
    const rootRows: Array<Row> = [];
    for (const id of [...roots].sort(byTitle)) {
      const rowId = `${section}:${id}`;
      const kids = [...(children.get(id) ?? [])].sort(byTitle).map((kid) =>
        row(
          `${section}:${kid}`,
          rowId,
          "category",
          tags.get(kid)?.title ?? "",
          leaves.get(`${section}:${kid}`) ?? nothing,
          {
            categoryId: kid,
            ...budgetOf(kid, null),
          },
        ),
      );
      const root = row(
        rowId,
        section,
        "category",
        tags.get(id)?.title ?? "",
        plus(leaves.get(rowId) ?? nothing, total(kids)),
        // A budget is a total with the children's; without its own, it is their sum.
        { categoryId: id, ...budgetOf(id, sum(kids)) },
      );
      rootRows.push(root);
      sectionRows.push(root, ...kids);
    }
    const none = leaves.get(`${section}:none`);
    if (none !== undefined) {
      const uncategorized = row(
        `${section}:none`,
        section,
        "uncategorized",
        "Without category",
        none,
      );
      rootRows.push(uncategorized);
      sectionRows.push(uncategorized);
    }
    const sums = total(rootRows);
    out.push(
      row(
        section,
        null,
        "section",
        income ? "Income" : "Expense",
        sums,
        budgetOf(totalBudgetTag, sum(rootRows)),
      ),
      ...sectionRows,
    );
    return sums;
  });
  const groups = transferGroups.flatMap((group) => {
    const leaf = leaves.get(`transfers:${group.id}`);
    return leaf === undefined
      ? []
      : [row(`transfers:${group.id}`, "transfers", "accountGroup", group.name, leaf)];
  });
  const transfers = total(groups);
  const [income = nothing, expense = nothing] = totals;
  out.push(
    row("transfers", null, "section", "Transfers (net inflow)", transfers),
    ...groups,
    row("net", null, "total", "Net (income - expense + transfers)", {
      planned: income.planned - expense.planned + transfers.planned,
      fact: income.fact - income.refund - (expense.fact - expense.refund) + transfers.fact,
      refund: 0n,
    }),
  );
  return out;
};

/** The report of the months `from`..`to`, both counts of months. */
const report = Effect.fnUntraced(function* (
  call: Call,
  from: number,
  to: number,
  includeExcludedAccounts = false,
) {
  if (to < from) {
    return yield* fail("to: before from");
  }
  if (to - from >= 24) {
    return yield* fail("at most 24 months");
  }
  const { user } = call;
  // Whether month "2026-03" with monthStartDay 25 starts on 25 March, as here, or on 25
  // February is not known (docs/protocol/unknowns.md).
  const day = Math.max(user.monthStartDay, 1);
  const periods = Array.from({ length: to - from + 1 }, (_, i) => ({
    month: startOf(from + i, 1).slice(0, 7),
    from: startOf(from + i, day),
    /** Exclusive. */
    to: startOf(from + i + 1, day),
    leaves: new Map<string, Sums>(),
  }));
  const accounts = yield* call.accounts;
  const tags = yield* call.tags;
  const inBalance = new Set(
    [...accounts.values()].flatMap((account) =>
      (includeExcludedAccounts || account.inBalance) && account.type !== "debt" ? [account.id] : [],
    ),
  );
  /** Adds one operation to its row, in the user's currency at the operation's date. */
  const book = Effect.fnUntraced(function* (legs: Legs, date: string, planned: boolean) {
    const period = periods.find((each) => date >= each.from && date < each.to);
    if (period === undefined) {
      return;
    }
    const [into, from] = [legs.incomeAccount ?? "", legs.outcomeAccount ?? ""];
    // Outside the balance, between accounts in it, or between accounts outside it, nothing
    // changes.
    if (into === from ? !inBalance.has(into) : inBalance.has(into) === inBalance.has(from)) {
      return;
    }
    const incoming = into === from ? typeOf(legs) === "income" : inBalance.has(into);
    const amount = yield* call.convert(
      incoming ? legs.income : legs.outcome,
      incoming ? legs.incomeInstrument : legs.outcomeInstrument,
      user.currency,
      date,
    );
    let row: string;
    let sums: Sums;
    if (into === from) {
      const tag = tags.get(legs.tag?.[0] ?? "");
      // Money back in an expense category is a refund, and so is money out of an income one.
      const refund =
        tag !== undefined &&
        (incoming ? tag.showOutcome && !tag.showIncome : tag.showIncome && !tag.showOutcome);
      row = `${incoming !== refund ? "income" : "expense"}:${tag?.id ?? "none"}`;
      sums = planned
        ? { ...nothing, planned: refund ? -amount : amount }
        : refund
          ? { ...nothing, refund: amount }
          : { ...nothing, fact: amount };
    } else {
      const other = accounts.get(incoming ? from : into)?.type;
      const group =
        other === "debt"
          ? "debts"
          : other === "loan"
            ? "loans"
            : other === "deposit"
              ? "deposits"
              : "other";
      row = `transfers:${group}`;
      const signed = incoming ? amount : -amount;
      sums = planned ? { ...nothing, planned: signed } : { ...nothing, fact: signed };
    }
    period.leaves.set(row, plus(period.leaves.get(row) ?? nothing, sums));
  });
  const [first, last] = [periods[0]?.from ?? "", addDays(periods.at(-1)?.to ?? "", -1)];
  for (const transaction of yield* call.dated(kinds.transaction, first, last)) {
    if (!transaction.deleted) {
      yield* book(transaction, transaction.date, false);
    }
  }
  for (const marker of yield* call.dated(kinds.reminderMarker, first, last)) {
    if (marker.state === "planned") {
      yield* book(marker, marker.date, true);
    }
  }
  const budgets = new Map(
    (yield* call.all(kinds.budget)).map((budget) => [Entities.budgetKey(budget), budget]),
  );
  const inBalanceAccountIds = [...inBalance].sort(compare);
  return {
    currency: call.code(user.currency),
    monthStartDay: day,
    inBalanceAccountIds: inBalanceAccountIds.length === 0 ? null : inBalanceAccountIds,
    months: periods.map((period) => ({
      month: period.month,
      from: period.from,
      /** Inclusive. */
      to: addDays(period.to, -1),
      rows: monthRows(period.leaves, tags, budgets, `${period.month}-01`),
    })),
  };
});

const reportArguments = decode(
  Schema.Struct({
    from: absent(Text),
    to: absent(Text),
    includeExcludedAccounts: absent(Flag),
  }),
);

export const getMonthlyReport = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* reportArguments(args);
  const from = yield* month("from", input.from ?? "");
  return yield* report(
    call,
    from,
    yield* month("to", input.to ?? ""),
    input.includeExcludedAccounts === true,
  );
});

// ---- upsert_monthly_report_budgets ----

const budgetsArguments = decode(
  Schema.Struct({
    budgets: absent(
      Schema.Array(
        Schema.Struct({
          month: absent(Text),
          categoryId: absent(Text),
          isIncome: absent(Flag),
          budget: absent(RawAmount),
        }),
      ),
    ),
  }),
);

export const upsertMonthlyReportBudgets = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* budgetsArguments(args);
  const items = yield* batch("budgets", input.budgets, true);
  const tags = yield* call.tags;
  const stored = new Map(
    (yield* call.all(kinds.budget)).map((budget) => [Entities.budgetKey(budget), budget]),
  );
  const written = new Map<string, Entities.Budget>();
  const months: Array<number> = [];
  for (const [i, item] of items.entries()) {
    const path = `budgets[${i}]`;
    for (const key of ["month", "categoryId", "isIncome", "budget"] as const) {
      if (item[key] === undefined) {
        return yield* fail(`${path}.${key}: required`);
      }
    }
    const at = yield* month(`${path}.month`, item.month ?? "");
    months.push(at);
    // Without a category it is the month's total budget.
    const tag = item.categoryId ?? totalBudgetTag;
    if (tag !== totalBudgetTag && !tags.has(tag)) {
      return yield* fail(`${path}.categoryId: unknown category ${tag}`);
    }
    const amount = yield* signedAmount(`${path}.budget`, item.budget ?? null);
    if (amount < 0n) {
      return yield* fail(`${path}.budget: must not be negative`);
    }
    const date = startOf(at, 1);
    const key = `${tag}#${date}`;
    const budget = written.get(key) ??
      stored.get(key) ?? { ...Entities.newBudget, user: call.space, date, tag };
    // An amount is an exact limit (locked), as the app writes it: unlocked would be read as the
    // amount plus the month's planned payments. 0 clears one the way ZenMoney's clients do, by
    // writing it unlocked with zero: the server ignores a budget's deletion (probes 262, 263).
    written.set(key, {
      ...budget,
      ...(item.isIncome === true
        ? { income: amount, incomeLock: amount > 0n }
        : { outcome: amount, outcomeLock: amount > 0n }),
      changed: call.now,
    });
  }
  const [from, to] = [Math.min(...months), Math.max(...months)];
  if (to - from >= 24) {
    return yield* fail("budgets: months span more than 24 months");
  }
  yield* call.push({ budget: [...written.values()] });
  return yield* report(call, from, to);
});
