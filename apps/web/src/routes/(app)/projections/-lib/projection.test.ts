import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { toUnits } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import { demoDiff } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";

import { interestTagIds } from "../../net-worth/-lib/savings.ts";
import {
  fromAverage,
  leftFor,
  loanEnds,
  milestones,
  pastMoney,
  project,
  reaches,
  runway,
  spreadOf,
} from "./projection";
import type { Plan } from "./projection";

const KZT = 10_543;
const today = "2026-11-18";
const now = monthSchema.parse("2026-11");
const kzt = (amount: number): Money => ({ units: toUnits(amount), instrument: KZT });
const demo = demoDiff(new Date("2026-11-18T09:00:00Z"));
const accounts = demo.account ?? [];
const transactions = demo.transaction ?? [];
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map((demo.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map((demo.merchant ?? []).map((merchant) => [merchant.id, merchant])),
  rates: buildRateTable({
    base: KZT,
    instruments: demo.instrument ?? [],
    days: [],
    maxAgeDays: 8,
    today,
  }),
};
const past = pastMoney({
  accounts,
  transactions,
  ctx,
  interestTags: interestTagIds(demo.tag ?? []),
  today,
  first: "2020-01-01",
});

describe("the past year", () => {
  it("has a day for each day and twelve whole months", () => {
    expect([past.dates[0], past.dates.at(-1)]).toEqual(["2025-11-18", today]);
    expect(past.total).toHaveLength(past.dates.length);
    expect(past.left).toHaveLength(12);
  });

  it("counts only whole months of a young ledger", () => {
    const young = pastMoney({
      accounts,
      transactions,
      ctx,
      interestTags: new Set(),
      today,
      first: "2026-08-10",
    });
    expect(young.dates[0]).toBe("2026-08-10");
    expect(young.left).toHaveLength(2);
  });
});

const steady = { ...past, total: [kzt(1000)], savings: kzt(400) };
const flat = spreadOf(fromAverage([kzt(10), kzt(10)]), 24);
const plan = (over: Partial<Plan>): Plan => ({
  id: "plan",
  name: "Plan",
  amount: kzt(-300),
  month: monthSchema.parse("2027-02"),
  repeat: "once",
  on: true,
  ...over,
});
const ahead = (plans: ReadonlyArray<Plan>, growth = 0, saves = false) =>
  project(
    steady,
    { left: Array.from({ length: 24 }, () => kzt(100)), growth, saves, plans },
    flat,
    { today, now },
  );
const at = (months: ReturnType<typeof ahead>, month: number) => months[month]?.expected;

describe("the projection", () => {
  it("starts from today and adds what is left each month", () => {
    const months = ahead([]);
    expect(at(months, 0)).toEqual(kzt(1000));
    expect(at(months, 24)).toEqual(kzt(3400));
    expect(months[24]?.date).toBe("2028-11-18");
  });

  it("lets only the savings earn, and keeps what they earn", () => {
    expect(at(ahead([], 0.1), 12)).toEqual(kzt(1000 + 1200 + 40));
    expect(at(ahead([], 0.1), 24)).toEqual(kzt(1000 + 2400 + 84));
  });

  it("lets what is left earn too once it goes into savings, and still finds what to keep", () => {
    const months = ahead([], 0.12, true);
    expect(at(months, 24)?.units).toBeGreaterThan(at(ahead([], 0.12), 24)?.units ?? 0);
    const last = months.at(-1);
    const more = last && leftFor(last.expected.units + toUnits(270), last, kzt(100));
    expect(more?.units).toBeGreaterThan(toUnits(110));
    expect(more?.units).toBeLessThan(toUnits(100 + 270 / 24));
  });

  it("counts a plan once, or from its month on", () => {
    const once = ahead([plan({})]);
    expect([at(once, 2), at(once, 3), at(once, 12)]).toEqual([kzt(1200), kzt(1000), kzt(1900)]);
    const monthly = ahead([plan({ repeat: "month", amount: kzt(50) })]);
    expect([at(monthly, 2), at(monthly, 3), at(monthly, 4)]).toEqual([
      kzt(1200),
      kzt(1350),
      kzt(1500),
    ]);
  });

  it("drops a single plan whose month went by and keeps a monthly one going", () => {
    const month = monthSchema.parse("2026-01");
    expect(at(ahead([plan({ month })]), 5)).toEqual(kzt(1500));
    expect(at(ahead([plan({ month, repeat: "month", amount: kzt(10) })]), 5)).toEqual(kzt(1550));
  });

  it("finds what to keep for the line to end at an amount", () => {
    const last = ahead([]).at(-1);
    expect(last && leftFor(toUnits(5800), last, kzt(100))).toEqual(kzt(200));
  });

  it("knows when an amount is reached, on the way up and down", () => {
    expect(reaches(ahead([]), toUnits(1250))).toBe(2.5);
    expect(reaches(ahead([]), toUnits(9000))).toBeNull();
    const falling = ahead([plan({ repeat: "month", amount: kzt(-350), month: now })]);
    expect(reaches(falling, 0)).toBe(4);
  });
});

describe("the range", () => {
  it("is nothing for months that are all alike, and widens for ones that vary", () => {
    expect(new Set([...flat.low, ...flat.high])).toEqual(new Set([0]));
    const { low, high } = spreadOf(fromAverage(past.left), 36);
    expect([low[0], high[0]]).toEqual([0, 0]);
    expect(high[36] ?? 0).toBeGreaterThan(high[6] ?? 0);
    expect(low[36] ?? 0).toBeLessThan(low[6] ?? 0);
  });

  it("is the same every time", () => {
    expect(spreadOf(fromAverage(past.left), 12)).toEqual(spreadOf(fromAverage(past.left), 12));
  });
});

describe("months of living", () => {
  it("names round lengths between two amounts", () => {
    expect(milestones(500, 2500, 100, 3).map((s) => s.months)).toEqual([6, 12, 24]);
    expect(milestones(500, 2500, 0, 3)).toEqual([]);
  });

  it("lays the days out by month, today's money first", () => {
    const { unit, blocks } = runway(today, 20, 45);
    expect(unit).toBe("day");
    expect(blocks.map((b) => [b.start, b.dots.length])).toEqual([
      ["2026-11-01", 12],
      ["2026-12-01", 31],
      ["2027-01-01", 2],
    ]);
    expect(blocks.flatMap((b) => b.dots).filter((dot) => dot === "now")).toHaveLength(20);
  });

  it("marks the days that would be gone when the money goes down", () => {
    const dots = runway(today, 40, 15).blocks.flatMap((b) => b.dots);
    expect([dots.length, dots[14], dots[15]]).toEqual([40, "now", "lost"]);
  });

  it("counts in weeks, then in months, when it lasts for years", () => {
    const { unit, blocks } = runway(today, 365 * 5, 100);
    expect([unit, blocks[0]?.start, blocks[1]?.dots.length]).toEqual(["week", "2026-01-01", 52]);
    const long = runway(today, 365 * 200, 100);
    expect([long.unit, long.blocks[1]?.dots.length]).toEqual(["month", 12]);
    expect(long.blocks.length).toBeLessThanOrEqual(51);
  });
});

it("finds the month after a loan's last payment", () => {
  const [loan] = loanEnds(accounts, transactions, now);
  expect(loan?.payment.units).toBeGreaterThan(0);
  expect((loan?.month ?? "") > now).toBe(true);
});
