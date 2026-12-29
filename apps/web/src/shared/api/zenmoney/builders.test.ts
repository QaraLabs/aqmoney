// Account grouping and the builders of tags, merchants and budgets: valid rows the engine accepts.
import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money";

import { accountGroup, groupAccounts } from "./accounts";
import { buildBudget } from "./budgets";
import { demoDiff, demoIds } from "./fixture";
import { buildMerchant } from "./merchants";
import { createReplica, deletionRow } from "./replica";
import { budgetSchema, merchantSchema, tagSchema } from "./schema";
import { fixtureSource } from "./source";
import { buildTag } from "./tags";

const d = demoDiff(new Date(2026, 10, 18));
const context = { user: demoIds.user, now: 1_800_000_000 };

describe("accounts", () => {
  it("groups by account type and flags, in panel order", () => {
    expect(accountGroup({ inBalance: false, type: "debt", savings: false })).toBe("debts");
    expect(accountGroup({ inBalance: false, type: "deposit", savings: true })).toBe("savings");
    expect(accountGroup({ inBalance: false, type: "deposit", savings: null })).toBe("savings");
    expect(accountGroup({ inBalance: true, type: "deposit", savings: false })).toBe("savings");
    expect(accountGroup({ inBalance: false, type: "deposit", savings: false })).toBe("reserves");
    expect(accountGroup({ inBalance: false, type: "loan", savings: null })).toBe("loans");
    expect(accountGroup({ inBalance: false, type: "ccard", savings: null })).toBe("accounts");
    expect(accountGroup({ inBalance: false, type: "emoney", savings: false })).toBe("accounts");
    expect(accountGroup({ inBalance: false, type: "checking", savings: true })).toBe("savings");
    const groups = groupAccounts(d.account ?? []);
    expect(groups.map((g) => g.group)).toEqual(["accounts", "savings", "debts", "loans"]);
    const titles = groups[0]?.accounts.map((a) => a.title) ?? [];
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
    // archived accounts are kept apart, in their own group
    const loans = groups.find((g) => g.group === "loans");
    expect(loans?.accounts.map((a) => a.id)).toEqual([demoIds.account.loan]);
    expect(loans?.archived.map((a) => a.id)).toEqual([demoIds.account.oldLoan]);
    expect(groups[0]?.archived.map((a) => a.id)).toEqual([demoIds.account.oldCard]);
    expect(groups[0]?.accounts.some((a) => a.archive)).toBe(false);
    // every standard group is there even when it has no accounts
    expect(groupAccounts([]).map((g) => [g.group, g.accounts.length, g.archived.length])).toEqual([
      ["accounts", 0, 0],
      ["savings", 0, 0],
      ["debts", 0, 0],
      ["loans", 0, 0],
    ]);
  });
});

describe("builders", () => {
  it("build rows that match the schemas", () => {
    const tag = buildTag({ title: " Pets ", parent: demoIds.tag.home }, { ...context, id: "t1" });
    expect(tagSchema.parse(tag)).toEqual(tag);
    expect(tag).toMatchObject({
      title: "Pets",
      parent: demoIds.tag.home,
      showOutcome: true,
      showIncome: false,
    });
    expect(buildTag({ title: "Bonus", income: true }, context)).toMatchObject({
      showIncome: true,
      showOutcome: false,
    });

    const merchant = buildMerchant({ title: "Corner Shop" }, { ...context, id: "m1" });
    expect(merchantSchema.parse(merchant)).toEqual(merchant);

    const budget = buildBudget(
      { month: "2026-11", tag: demoIds.tag.cafe, outcome: money(25000.5, demoIds.instrument.KZT) },
      context,
    );
    expect(budgetSchema.parse(budget)).toEqual(budget);
    expect(budget).toMatchObject({
      date: "2026-11-01",
      outcome: 25000.5,
      outcomeLock: true,
      income: 0,
      incomeLock: false,
    });
  });

  it("produce saves the engine applies: a new tag, a budget replacing its month, a merchant deletion", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const tag = buildTag({ title: "Pets" }, { user: demoIds.user });
    const budget = buildBudget(
      { month: "2026-11", tag: demoIds.tag.cafe, outcome: money(1, demoIds.instrument.KZT) },
      { user: demoIds.user },
    );
    await replica.save({
      tag: [tag],
      budget: [budget],
      deletion: [deletionRow("merchant", demoIds.merchant.yandexGo, demoIds.user)],
    });
    expect(replica.get("tag").has(tag.id)).toBe(true);
    expect(replica.get("budget").get(`${demoIds.tag.cafe}#2026-11-01`)?.outcome).toBe(1);
    expect(replica.get("budget").size).toBe(d.budget?.length);
    expect(replica.get("merchant").has(demoIds.merchant.yandexGo)).toBe(false);
  });
});
