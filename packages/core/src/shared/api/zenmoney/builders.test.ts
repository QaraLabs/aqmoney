// Account grouping and the builders of tags, merchants and budgets: valid rows the engine accepts.
import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";

import { accountGroup, depositToChecking, groupAccounts } from "./accounts.ts";
import { buildBudget } from "./budgets.ts";
import { demoDiff, demoIds } from "./fixture.ts";
import { buildMerchant } from "./merchants.ts";
import { createReplica, deletionRow } from "./replica.ts";
import { budgetSchema, merchantSchema, tagSchema } from "./schema.ts";
import { fixtureSource } from "./source.ts";
import { buildTag } from "./tags.ts";

const d = demoDiff(new Date(2026, 10, 18));
const context = { user: demoIds.user, now: 1_800_000_000 };

describe("accounts", () => {
  it("converts a funded deposit in place without posting its principal again", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const id = demoIds.account.deposit;
    const deposit = replica.get("account").get(id);
    if (!deposit) {
      throw new Error("fixture has a deposit");
    }
    expect(deposit.startBalance).toBeGreaterThan(0);
    const history = structuredClone(replica.list("transaction"));
    await replica.save({ account: [depositToChecking(deposit)] });
    expect(replica.get("account").get(id)).toMatchObject({
      type: "checking",
      id,
      title: deposit.title,
      balance: deposit.balance,
      instrument: deposit.instrument,
      company: deposit.company,
      startBalance: 0,
      capitalization: null,
      percent: null,
      startDate: null,
      endDateOffset: null,
      endDateOffsetInterval: null,
      payoffStep: null,
      payoffInterval: null,
    });
    expect(replica.list("transaction")).toEqual(history);
  });

  it.each(["На погашение", "For repayments", "Несие төлемдеріне"])(
    "recognises a payment account marked in any language: %s",
    (suffix) => {
      const bank = {
        type: "checking",
        inBalance: false,
        savings: false,
        title: `Home - ${suffix}`,
      };
      expect(accountGroup(bank)).toBe("reserves");
      expect(accountGroup({ ...bank, type: "deposit" })).toBe("reserves");
      expect(accountGroup({ ...bank, inBalance: true })).toBe("accounts");
      expect(accountGroup({ ...bank, savings: true })).toBe("savings");
      expect(accountGroup({ ...bank, title: "Home" })).toBe("accounts");
    },
  );

  it("groups by account type and flags, in panel order", () => {
    const off = { title: "Main", inBalance: false };
    expect(accountGroup({ ...off, type: "debt", savings: false })).toBe("debts");
    expect(accountGroup({ ...off, type: "deposit", savings: true })).toBe("savings");
    expect(accountGroup({ ...off, type: "deposit", savings: null })).toBe("savings");
    expect(accountGroup({ ...off, type: "deposit", savings: false })).toBe("savings");
    expect(accountGroup({ ...off, type: "loan", savings: null })).toBe("loans");
    expect(accountGroup({ ...off, type: "ccard", savings: null })).toBe("accounts");
    expect(accountGroup({ ...off, type: "emoney", savings: false })).toBe("accounts");
    expect(accountGroup({ ...off, type: "checking", savings: true })).toBe("savings");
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
      { month: "2026-11", tag: demoIds.tag.cafe, outcome: money(25_000.5, demoIds.instrument.KZT) },
      context,
    );
    expect(budgetSchema.parse(budget)).toEqual(budget);
    expect(budget).toMatchObject({
      date: "2026-11-01",
      outcome: 25_000.5,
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
