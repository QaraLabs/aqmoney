import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import { agendaOf, agendaTarget } from "./agenda.ts";

const d = demoDiff(new Date(2026, 10, 18));
const today = "2026-11-18";
const context = {
  currency: demoIds.instrument.KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
};
const base = d.reminderMarker?.find((mk) => mk.id === demoIds.marker.rent2);
if (!base) {
  throw new Error("fixture changed");
}

const marker = (id: string, date: string, more: Partial<ReminderMarker> = {}): ReminderMarker => ({
  ...base,
  id,
  date,
  state: "planned",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 1000,
  incomeInstrument: demoIds.instrument.KZT,
  outcomeInstrument: demoIds.instrument.KZT,
  ...more,
});
const markers = [
  marker("later", "2027-02-01"),
  marker("long-missed", "2025-03-01"),
  marker("missed", "2026-11-10"),
  marker("skipped", "2026-11-12", { state: "deleted" }),
  marker("recorded", "2026-11-20", { state: "processed" }),
  marker("today", today),
  marker("soon", "2026-12-01"),
  marker("soon-too", "2026-12-01", { outcome: 500 }),
];
const agenda = agendaOf(markers, { today, context, matches: () => true });

describe("agendaOf", () => {
  it("keeps the missed ones apart, latest first, and the days to come soonest first", () => {
    expect(agenda.missed.map((t) => t.id)).toEqual(["missed", "long-missed"]);
    expect(agenda.days.map((g) => [g.date, g.transactions.map((t) => t.id)])).toEqual([
      [today, ["today"]],
      ["2026-12-01", ["soon", "soon-too"]],
      ["2027-02-01", ["later"]],
    ]);
    expect(agenda.days[1]?.expenses.money.units).toBe(15_000_000);
  });

  it("leaves out what was recorded or skipped, and what the filters take out", () => {
    expect(agenda.markers.has("skipped")).toBe(false);
    expect(agenda.markers.has("recorded")).toBe(false);
    const some = agendaOf(markers, { today, context, matches: (t) => t.outcome === 500 });
    expect([...some.markers.keys()]).toEqual(["soon-too"]);
    expect(some.missed).toEqual([]);
  });
});

describe("agendaTarget", () => {
  it("goes to the day, to a missed operation, or to the next day with a plan", () => {
    expect(agendaTarget(agenda, "2026-12-01")).toBe("day-2026-12-01");
    expect(agendaTarget(agenda, "2026-11-10")).toBe("missed");
    expect(agendaTarget(agenda, "2026-12-02")).toBe("day-2027-02-01");
    expect(agendaTarget(agenda, "2028-01-01")).toBe("day-2027-02-01");
    expect(
      agendaTarget(agendaOf([], { today, context, matches: () => true }), today),
    ).toBeUndefined();
  });
});
