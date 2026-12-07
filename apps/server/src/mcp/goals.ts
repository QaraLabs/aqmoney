// Financial context and goals: list_financial_context_items, upsert_financial_context_items,
// delete_financial_context_items and get_goal_progress.
//
// A financial context item is a row of our own (mcp_context_items): a record of something the
// user said, or a structured goal.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import type * as Money from "../money/Money.ts";
import { debts } from "./accounts.ts";
import {
  absent,
  add,
  addDays,
  batch,
  count,
  creationRequest,
  date,
  decode,
  fail,
  filter,
  type Mutable,
  nullable,
  pageOf,
  paging,
  RawAmount,
  signedAmount,
  Text,
  Texts,
} from "./arguments.ts";
import { type Call, type ContextItem, kinds } from "./Ledger.ts";
import { compare } from "./text.ts";

const RecordData = Schema.Struct({ description: Text, relatedGoals: Texts });

const GoalData = Schema.Struct({
  goalType: Text,
  title: Text,
  amount: Json.Amount,
  instrument: Text,
  startDate: Text,
  targetDate: nullable(Text),
  accountIds: nullable(Texts),
  accountPresetType: nullable(Text),
  completionDate: nullable(Text),
});
type GoalData = typeof GoalData.Type;

// A stored item was written by this module.
const stored = <T, E>(schema: Schema.Codec<T, E>) => {
  const decodeData = Schema.decodeUnknownEffect(schema);
  const encodeData = Schema.encodeEffect(schema);
  return {
    read: (data: string) => Effect.suspend(() => decodeData(Json.parse(data))).pipe(Effect.orDie),
    write: (value: T) => Effect.map(Effect.orDie(encodeData(value)), Json.stringify),
  };
};
const records = stored(RecordData);
const goals = stored(GoalData);

/** An item as the tools show it: {id, type, ...fields, created, changed}. */
const itemOut = Effect.fnUntraced(function* (item: ContextItem, liveGoals: ReadonlySet<string>) {
  const { id, type, created, changed } = item;
  if (type === "goal") return { id, type, ...(yield* goals.read(item.data)), created, changed };
  const record = yield* records.read(item.data);
  // A deleted goal is no longer related.
  const relatedGoals = record.relatedGoals.filter((goal) => liveGoals.has(goal));
  return { id, type, ...record, relatedGoals, created, changed };
});

const liveGoalsOf = (items: ReadonlyArray<ContextItem>): ReadonlySet<string> =>
  new Set(items.filter((item) => !item.deleted && item.type === "goal").map((item) => item.id));

// ---- list_financial_context_items ----

const listArguments = decode(Schema.Struct({ limit: absent(Schema.Int), cursor: absent(Text) }));

export const listFinancialContextItems = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* listArguments(args);
  const page = yield* paging(input.limit, input.cursor);
  const live = (yield* call.contextItems).filter((item) => !item.deleted);
  const liveGoals = liveGoalsOf(live);
  const { rows, nextCursor } = pageOf(live, page);
  return {
    data: yield* Effect.forEach(rows, (item) => itemOut(item, liveGoals)),
    references: {},
    nextCursor,
  };
});

// ---- upsert_financial_context_items ----

const recordFields = { description: absent(Text), relatedGoals: absent(Texts) };
const goalFields = {
  goalType: absent(Text),
  title: absent(Text),
  amount: absent(RawAmount),
  instrument: absent(Text),
  startDate: absent(Text),
  targetDate: absent(Text),
  accountIds: absent(Texts),
  accountPresetType: absent(Text),
  completionDate: absent(Text),
};
const Item = Schema.Struct({
  id: absent(Text),
  type: absent(Text),
  ...recordFields,
  ...goalFields,
});
type Item = typeof Item.Type;

const upsertArguments = decode(
  Schema.Struct({ requestId: absent(Text), items: absent(Schema.Array(Item)) }),
);

const applyGoal = Effect.fnUntraced(function* (
  call: Call,
  path: string,
  item: Item,
  before: GoalData,
  create: boolean,
) {
  const goal: Mutable<GoalData> = { ...before };
  if (create) {
    for (const key of ["goalType", "title", "amount"] as const) {
      if (item[key] === undefined) return yield* fail(`${path}.${key}: required to create a goal`);
    }
  }
  if (item.goalType !== undefined) {
    goal.goalType = item.goalType ?? "";
    if (!["SAVING", "PURCHASE", "DEBT"].includes(goal.goalType)) {
      return yield* fail(`${path}.goalType: SAVING, PURCHASE or DEBT`);
    }
  }
  if (item.title !== undefined) {
    goal.title = (item.title ?? "").trim();
    if (goal.title === "") return yield* fail(`${path}.title: must not be empty`);
  }
  if (item.amount !== undefined) goal.amount = yield* signedAmount(`${path}.amount`, item.amount);
  if (goal.goalType !== "DEBT" && goal.amount < 100n) {
    return yield* fail(
      `${path}.amount: must be at least 0.01 (only DEBT goals may target 0 or less)`,
    );
  }
  if (item.instrument !== undefined) {
    goal.instrument = call.code(
      yield* call.instrument(item.instrument ?? "", `${path}.instrument`),
    );
  }
  if (item.startDate !== undefined) {
    goal.startDate = yield* date(`${path}.startDate`, item.startDate ?? "");
  }
  for (const key of ["targetDate", "completionDate"] as const) {
    const day = item[key];
    if (day !== undefined) goal[key] = day === null ? null : yield* date(`${path}.${key}`, day);
  }
  if (item.accountIds !== undefined) {
    if (item.accountIds !== null) {
      const ids = yield* count(`${path}.accountIds`, item.accountIds, 1, 100);
      const accounts = yield* call.accounts;
      const lines = yield* debts(call);
      for (const id of ids) {
        const type = accounts.get(id)?.type;
        if ((type === undefined || type === "debt") && !lines.has(id)) {
          return yield* fail(`${path}.accountIds: unknown account ${id}`);
        }
      }
      goal.accountPresetType = null;
    }
    goal.accountIds = item.accountIds;
  }
  if (item.accountPresetType !== undefined) {
    const preset = item.accountPresetType;
    if (preset !== null) {
      if (preset !== "savings" && preset !== "non_debt") {
        return yield* fail(`${path}.accountPresetType: savings or non_debt`);
      }
      if (item.accountIds !== undefined && item.accountIds !== null) {
        return yield* fail(`${path}: give accountIds or accountPresetType, not both`);
      }
      goal.accountIds = null;
    }
    goal.accountPresetType = preset;
  }
  if (goal.accountIds === null && goal.accountPresetType === null) {
    return yield* fail(`${path}: a goal needs accountIds or accountPresetType`);
  }
  return goal;
});

export const upsertFinancialContextItems = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* upsertArguments(args);
  const items = yield* batch("items", input.items, true);
  const requestId = yield* creationRequest(
    input.requestId,
    items.filter((item) => item.id === undefined).length,
  );
  const known = new Map((yield* call.contextItems).map((item) => [item.id, item]));
  const results: Array<{ readonly status: string; readonly id: string }> = [];
  const written: Array<ContextItem> = [];
  for (const [i, item] of items.entries()) {
    const path = `items[${i}]`;
    const { type } = item;
    if (type !== "record" && type !== "goal") return yield* fail(`${path}.type: record or goal`);
    const foreign = Object.keys(type === "goal" ? recordFields : goalFields).find(
      (key) => key in item,
    );
    if (foreign !== undefined) {
      return yield* fail(`${path}: unknown property ${JSON.stringify(foreign)} for a ${type}`);
    }
    const create = item.id === undefined;
    const id = create ? call.requestId(requestId, "context", i) : (item.id ?? "");
    const before = known.get(id);
    if (create && before !== undefined) {
      results.push({ status: before.deleted ? "already_deleted" : "already_exists", id });
      continue;
    }
    if (!create && (before === undefined || before.deleted)) {
      return yield* fail(`${path}.id: unknown item ${id}`);
    }
    if (before !== undefined && before.type !== type) {
      return yield* fail(`${path}.type: item ${id} is a ${before.type}`);
    }
    let data: string;
    if (type === "record") {
      const record = before === undefined ? undefined : yield* records.read(before.data);
      const description =
        item.description === undefined ? record?.description : (item.description ?? "").trim();
      if (description === undefined) {
        return yield* fail(`${path}.description: required to create a record`);
      }
      if (description === "") return yield* fail(`${path}.description: must not be empty`);
      for (const goal of item.relatedGoals ?? []) {
        const related = known.get(goal);
        if (related === undefined || related.deleted || related.type !== "goal") {
          return yield* fail(`${path}.relatedGoals: unknown goal ${goal}`);
        }
      }
      const relatedGoals =
        item.relatedGoals === undefined ? (record?.relatedGoals ?? []) : (item.relatedGoals ?? []);
      data = yield* records.write({ description, relatedGoals });
    } else {
      const goal =
        before === undefined
          ? {
              goalType: "",
              title: "",
              amount: 0n,
              instrument: call.code(call.user.currency),
              startDate: call.today,
              targetDate: null,
              accountIds: null,
              accountPresetType: null,
              completionDate: null,
            }
          : yield* goals.read(before.data);
      data = yield* goals.write(yield* applyGoal(call, path, item, goal, create));
    }
    const saved: ContextItem = {
      id,
      type,
      data,
      created: before?.created ?? call.now,
      changed: call.now,
      deleted: false,
    };
    known.set(id, saved);
    written.push(saved);
    results.push({ status: create ? "created" : "updated", id });
  }
  yield* call.saveContextItems(written);
  const after = yield* call.contextItems;
  const liveGoals = liveGoalsOf(after);
  return {
    results: yield* Effect.forEach(
      results,
      Effect.fnUntraced(function* (result) {
        const item = after.find((each) => each.id === result.id && !each.deleted);
        return item === undefined ? result : { ...result, item: yield* itemOut(item, liveGoals) };
      }),
    ),
  };
});

// ---- delete_financial_context_items ----

const deleteArguments = decode(
  Schema.Struct({ items: absent(Schema.Array(Schema.Struct({ id: Text, type: Text }))) }),
);

export const deleteFinancialContextItems = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* deleteArguments(args);
  const items = yield* count("items", input.items ?? [], 1, 200);
  const known = new Map((yield* call.contextItems).map((item) => [item.id, item]));
  const results = [];
  for (const [i, { id, type }] of items.entries()) {
    const item = known.get(id);
    if (item === undefined) return yield* fail(`items[${i}]: unknown item ${id}`);
    if (item.type !== type) return yield* fail(`items[${i}].type: item ${id} is a ${item.type}`);
    results.push({ id, status: item.deleted ? "already_deleted" : "deleted" });
  }
  // Records that mention a deleted goal stay.
  yield* call.deleteContextItems(
    results.filter((result) => result.status === "deleted").map((result) => result.id),
  );
  return { results };
});

// ---- get_goal_progress ----

/** Every account's balance at the end of a date in its own currency, virtual debts included. */
const balancesAt = Effect.fnUntraced(function* (call: Call, day: string) {
  const balances = new Map<string, Money.Money>();
  const instruments = new Map<string, number>();
  for (const account of (yield* call.accounts).values()) {
    if (account.type === "debt") continue;
    instruments.set(account.id, account.instrument);
    // The sync engine's rule: a loan or deposit starts from nothing.
    if (account.type !== "loan" && account.type !== "deposit") {
      balances.set(account.id, account.startBalance);
    }
  }
  for (const transaction of yield* call.dated(kinds.transaction, undefined, day)) {
    if (transaction.deleted) continue;
    for (const [account, amount] of [
      [transaction.incomeAccount ?? "", transaction.income],
      [transaction.outcomeAccount ?? "", -transaction.outcome],
    ] as const) {
      if (instruments.has(account)) balances.set(account, add(balances.get(account) ?? 0n, amount));
    }
  }
  for (const line of (yield* debts(call, day)).values()) {
    balances.set(line.id, line.balance);
    instruments.set(line.id, line.instrument);
  }
  return {
    /** An account's balance in another currency at the rates of `at`. */
    in: (account: string, instrument: number, at: string) =>
      call.convert(balances.get(account) ?? 0n, instruments.get(account) ?? 0, instrument, at),
    positive: [...balances].filter(([, balance]) => balance > 0n).map(([account]) => account),
  };
});

/** a/b within 0..1, rounded to four places. */
const ratio = (a: Money.Money, b: Money.Money): number =>
  b <= 0n ? 1 : Math.round(Math.min(Math.max(Number(a) / Number(b), 0), 1) * 10000) / 10000;

const progressArguments = decode(Schema.Struct({ date: absent(Text), goalIds: absent(Texts) }));

export const getGoalProgress = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* progressArguments(args);
  const day =
    input.date === undefined || input.date === null ? call.today : yield* date("date", input.date);
  const wanted = yield* filter("goalIds", input.goalIds);
  const live = (yield* call.contextItems).filter((item) => !item.deleted && item.type === "goal");
  const unknown = wanted?.find((id) => !live.some((item) => item.id === id));
  if (unknown !== undefined) return yield* fail(`goalIds: unknown goal ${unknown}`);
  const ids = wanted ?? live.map((item) => item.id);
  const accounts = [...(yield* call.accounts).values()].filter(
    (account) => !account.archive && account.type !== "debt",
  );
  const presets = new Map([
    ["savings", accounts.filter((account) => account.savings === true)],
    ["non_debt", accounts.filter((account) => account.type !== "loan")],
  ]);
  const currency = call.user.currency;
  const balances = yield* balancesAt(call, day);
  // What each account holds, in the user's currency. Goals draw from it in priority order.
  const available = new Map<string, Money.Money>();
  for (const account of balances.positive) {
    available.set(account, yield* balances.in(account, currency, day));
  }
  const progress = new Map<string, Record<string, unknown>>();
  const competing = [];
  for (const id of new Set(ids)) {
    const item = live.find((each) => each.id === id);
    if (item === undefined) continue;
    const goal = yield* goals.read(item.data);
    const instrument = yield* call.instrument(goal.instrument, "goal instrument");
    const accountIds =
      goal.accountPresetType === null
        ? (goal.accountIds ?? [])
        : (presets.get(goal.accountPresetType) ?? []).map((account) => account.id).sort(compare);
    const held = (from: typeof balances) =>
      Effect.map(
        Effect.forEach(accountIds, (account) => from.in(account, instrument, day)),
        (amounts) => add(...amounts),
      );
    const accountsBalance = yield* held(balances);
    const improvement = goal.goalType === "DEBT" && goal.amount <= 0n;
    const shown = {
      goalId: id,
      title: goal.title,
      goalType: goal.goalType,
      status: "active",
      instrument: goal.instrument,
      target: goal.amount,
      current: 0n,
      remaining: 0n,
      progress: 0,
      measure: improvement ? "improvement" : "funds",
      accountsBalance,
      accountIds,
      startDate: goal.startDate,
      targetDate: goal.targetDate,
      completionDate: goal.completionDate,
    };
    const left = (current: Money.Money) => (goal.amount > current ? goal.amount - current : 0n);
    if (goal.completionDate !== null && goal.completionDate <= day) {
      // Whether a completed goal still holds funds is not known; ours gives them back.
      progress.set(id, { ...shown, status: "completed", current: goal.amount, progress: 1 });
    } else if (goal.startDate > day) {
      progress.set(id, { ...shown, status: "not_started" });
    } else if (improvement) {
      // The debt left now against the debt left the day before the goal started.
      const baseline = yield* held(yield* balancesAt(call, addDays(goal.startDate, -1)));
      progress.set(id, {
        ...shown,
        current: accountsBalance,
        remaining: left(accountsBalance),
        progress:
          accountsBalance >= goal.amount
            ? 1
            : goal.amount > baseline
              ? ratio(accountsBalance - baseline, goal.amount - baseline)
              : 0,
        baseline,
      });
    } else {
      const target = yield* call.convert(goal.amount, instrument, currency, day);
      competing.push({ id, goal, instrument, accountIds, target, shown, left });
    }
  }
  // A goal with a deadline comes first, the nearest first; then debts, then the larger target.
  competing.sort(
    (a, b) =>
      Number(a.goal.targetDate === null) - Number(b.goal.targetDate === null) ||
      compare(a.goal.targetDate ?? "", b.goal.targetDate ?? "") ||
      Number(b.goal.goalType === "DEBT") - Number(a.goal.goalType === "DEBT") ||
      (a.target === b.target ? 0 : a.target > b.target ? -1 : 1) ||
      compare(a.id, b.id),
  );
  for (const { id, goal, instrument, accountIds, target, shown, left } of competing) {
    let taken = 0n;
    for (const account of accountIds) {
      const have = available.get(account) ?? 0n;
      const take = have < target - taken ? have : target - taken;
      if (take <= 0n) continue;
      available.set(account, have - take);
      taken += take;
    }
    // At 100% the target itself, so that rounding does not drift.
    const current =
      taken >= target ? goal.amount : yield* call.convert(taken, currency, instrument, day);
    progress.set(id, {
      ...shown,
      current,
      remaining: left(current),
      progress: ratio(current, goal.amount),
    });
  }
  return { date: day, data: ids.map((id) => progress.get(id)) };
});
