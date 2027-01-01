import { describe, expect, it } from "vite-plus/test";
import type { SubscriptionChoice } from "#/lib/device-preferences.ts";
import { money } from "#/lib/money.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { eventSummary, inEvent, suggestedEvents } from "./events.ts";
import { withPurchases } from "./use-events.ts";
import { subscriptions } from "#/subscriptions/subscriptions.ts";

const today = "2027-02-10";
const demo = demoDiff(new Date(2027, 1, 10));
const { KZT, USD } = demoIds.instrument;
const { card, wallet } = demoIds.account;
const ledger = {
  monthStartDay: 1,
  tagsById: new Map(demo.tag?.map((t) => [t.id, t])),
  accountsById: new Map(demo.account?.map((a) => [a.id, a])),
  merchantsById: new Map(demo.merchant?.map((m) => [m.id, m])),
  rates: buildRateTable({
    base: KZT,
    instruments: demo.instrument ?? [],
    today,
    maxAgeDays: 0,
    days: [{ date: "2027-01-31", rates: new Map([["usd", 0.002]]) }],
  }),
};
function purchase(id: string, changes: Partial<Transaction> = {}): Transaction {
  const template = demo.transaction?.[0];
  if (!template) {
    throw new Error("Missing demo transaction");
  }
  return {
    ...template,
    id,
    date: "2027-01-31",
    deleted: false,
    source: "api",
    qrCode: null,
    comment: null,
    payee: "Music",
    merchant: null,
    originalPayee: null,
    tag: [demoIds.tag.leisure],
    incomeAccount: card,
    outcomeAccount: card,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: 0,
    outcome: 1200,
    opOutcome: null,
    opOutcomeInstrument: null,
    ...changes,
  };
}
const kzt = (n: number) => money(n, KZT);

describe("subscriptions", () => {
  const history = [
    purchase("a", { date: "2026-11-30" }),
    purchase("b", { date: "2026-12-31" }),
    purchase("c", { outcome: 1500 }),
  ];
  const active: SubscriptionChoice = { payee: "Music", date: today, known: [], status: "active" };
  it("keeps regular bills out of totals until confirmed, and clamps the next renewal to February", () => {
    const suggested = subscriptions(history, ledger, today, [], [], []);
    expect(suggested.items[0]).toMatchObject({ status: "suggested", nextDate: "2027-02-28" });
    expect(suggested.annual).toEqual(kzt(0));
    const result = subscriptions(
      [...history, purchase("old", { date: "2026-02-10" })],
      ledger,
      today,
      [active],
      [],
      [],
    );
    expect(result.active[0]?.history.map((t) => t.id)).toEqual(["c", "b", "a", "old"]);
    expect(result.annual).toEqual(kzt(18_000));
    expect(result.paid).toEqual(kzt(3900));
  });
  it("uses the original tariff for the estimate and the actual account debits for spending", () => {
    const result = subscriptions(
      history.map((t) => ({ ...t, opOutcome: 2.99, opOutcomeInstrument: USD })),
      ledger,
      today,
      [active],
      [],
      [],
    );
    expect(result.active[0]?.price).toEqual(money(2.99, USD));
    expect(result.paid).toEqual(kzt(3900));
    expect(result.annualRates.rateDate).not.toBeNull();
  });
  it("matches the next planned renewal, ignoring skipped markers and one-offs", () => {
    const plan = demo.reminder?.find((r) => r.id === demoIds.reminder.gym);
    const marker = demo.reminderMarker?.find((r) => r.id === demoIds.marker.gym);
    if (!plan || !marker) {
      throw new Error("Missing demo reminder");
    }
    const next = { ...marker, date: "2027-03-01", payee: "MUSIC", merchant: null };
    const result = subscriptions(
      history,
      ledger,
      today,
      [active],
      [{ ...next, state: "deleted", date: today }, next],
      [{ ...plan, interval: "year" }],
    );
    expect(result.active[0]?.nextDate).toBe(next.date);
    expect(result.annual).toEqual(kzt(1500));
    expect(
      subscriptions(history, ledger, today, [active], [next], [{ ...plan, interval: null }])
        .active[0]?.marker,
    ).toBeUndefined();
  });
  it("counts a subscriptions category at once, leaves other bills out and offers yearly ones", () => {
    const template = demo.tag?.[0];
    if (!template) {
      throw new Error("Missing demo category");
    }
    const tag = { ...template, id: "subscriptions", title: "Подписки", parent: null };
    const filed = {
      ...ledger,
      tagsById: new Map([...ledger.tagsById, [tag.id, tag] as const]),
    };
    const rows = [
      ...history.map((t) => ({ ...t, tag: [tag.id] })),
      ...history.map((t) => ({ ...t, id: `rent ${t.id}`, payee: "Landlord" })),
      purchase("year", { payee: "Anime", date: "2026-08-20", tag: [tag.id], comment: "На год" }),
      purchase("once", { payee: "Donation", date: "2026-10-20", tag: [tag.id] }),
    ];
    const result = subscriptions(rows, filed, today, [], [], []);
    expect(result.items.map((i) => [i.payee, i.status, i.yearly, i.nextDate])).toEqual([
      ["Music", "active", false, "2027-02-28"],
      ["Anime", "suggested", true, "2027-08-20"],
    ]);
    const confirmed = { ...active, payee: "Anime" };
    expect(subscriptions(rows, filed, today, [confirmed], [], []).annual).toEqual(kzt(19_200));
  });
  it("keeps cancelled subscriptions under review when the recurring pattern ends", () => {
    const cancelled: SubscriptionChoice = {
      ...active,
      status: "cancelled",
      date: "2027-01-31",
      known: ["c"],
    };
    const check = (rows: Array<Transaction>) =>
      subscriptions(rows, ledger, "2027-08-01", [cancelled], [], []);
    expect(check(history).items[0]?.unexpected).toBe(false);
    expect(check([...history, purchase("d")]).items[0]?.unexpected).toBe(true);
    expect(check([...history, purchase("e", { date: today })]).items[0]?.unexpected).toBe(true);
    expect(check(history).annual).toEqual(kzt(0));
  });
});

it("nets refunds at their dated rates, without counting duplicate links, removed purchases or transfers", () => {
  const rows = [
    purchase("a"),
    purchase("b", { income: 200, outcome: 0 }),
    purchase("c", { income: 1200, incomeAccount: wallet }),
    purchase("d", { deleted: true }),
    purchase("e", {
      outcome: 3,
      outcomeInstrument: USD,
      incomeInstrument: USD,
      tag: [demoIds.tag.cafe],
    }),
  ];
  const event = {
    id: "event",
    name: "Trip",
    budget: kzt(3000),
    participants: ["A"],
    transactions: ["a", "b", "c", "d", "e", "e", "gone"],
  };
  const result = eventSummary(event, rows, ledger, ledger.rates, today);
  expect(result.total).toEqual(kzt(2500));
  expect(result.remaining).toEqual(kzt(500));
  expect(result.categories.map((g) => g.value)).toEqual([kzt(1500), kzt(1000)]);
  expect(result.rates.rateDate).toBe("2027-01-31");
  expect(result.rows.map((t) => t.id)).toEqual(["a", "b", "e"]);
});

it("takes in what is bought on an event's days, but for scheduled payments and what was left out", () => {
  const rows = [
    purchase("before", { date: "2027-01-09" }),
    purchase("a", { date: "2027-01-10" }),
    purchase("left out", { date: "2027-01-11" }),
    purchase("rent", { date: "2027-01-11", reminderMarker: demoIds.marker.gym }),
    purchase("b", { date: "2027-01-12" }),
    purchase("ticket", { date: "2026-12-01" }),
  ];
  const event = {
    id: "event",
    name: "Trip",
    budget: null,
    participants: [],
    transactions: ["ticket"],
    days: { from: "2027-01-10", to: "2027-01-12" },
    excluded: ["left out"],
  };
  const { rows: found } = eventSummary(event, rows, ledger, ledger.rates, today);
  expect(found.map((t) => t.id)).toEqual(["b", "a", "ticket"]);
});

it("holds just the purchases picked by hand, writing down only what its days do not say", () => {
  const trip = { id: "e", name: "Trip", participants: [], budget: null, transactions: ["gone"] };
  const event = { ...trip, days: { from: "2027-01-30", to: "2027-01-31" } };
  const rows = [
    purchase("on"),
    purchase("left out"),
    purchase("before", { date: "2027-01-02" }),
    purchase("other", { date: "2027-01-03" }),
  ];
  const picked = withPurchases(event, ["on", "before"], rows);
  expect(picked).toMatchObject({ transactions: ["before"], excluded: ["left out"] });
  expect(rows.map(inEvent(picked))).toEqual([true, false, true, false]);
});
it("suggests big purchases of one category close together, until they are in an event", () => {
  const usual = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((month) =>
    purchase(month, {
      date: `${month}-05`,
      outcome: 1000,
      payee: "Landlord",
      tag: [demoIds.tag.cafe],
    }),
  );
  const trip = [
    purchase("visa", { date: "2027-01-02", outcome: 20 }),
    purchase("flight", { date: "2027-01-10", outcome: 700, comment: "Tickets to Prague" }),
    purchase("hotel", { date: "2027-01-20", outcome: 400 }),
    purchase("share", { date: "2027-01-21", income: 100, outcome: 0 }),
    purchase("later", { date: "2027-02-09", outcome: 20 }),
  ];
  const all = [...usual, ...trip];
  const [found, ...others] = suggestedEvents([], all, ledger, today);
  expect(others).toEqual([]);
  expect(found?.name).toBe("Tickets to Prague");
  expect(found?.transactions.map((t) => t.id)).toEqual(["visa", "flight", "hotel", "share"]);
  const kept = {
    id: "event",
    name: "Prague",
    budget: null,
    participants: [],
    transactions: ["flight", "hotel"],
  };
  expect(suggestedEvents([kept], all, ledger, today)).toEqual([]);
});
