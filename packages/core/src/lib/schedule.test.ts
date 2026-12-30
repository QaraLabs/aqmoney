import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import {
  addMonths,
  deleteReminderChanges,
  recordingOf,
  aheadChanges,
  planTransaction,
  repeatChanges,
  restoreMarkerChanges,
  saveMarkerChanges,
  saveReminderChanges,
  scheduleDates,
  skipMarkerChanges,
} from "./schedule.ts";

const d = demoDiff(new Date(2026, 10, 18));
const rent = (d.reminder ?? []).find((r) => r.id === demoIds.reminder.rent);
const markers = d.reminderMarker ?? [];
const TODAY = "2026-11-18";

const rule = (interval: string | null, startDate: string, extra = {}) => ({
  interval,
  step: interval === null ? 0 : 1,
  points: [0],
  startDate,
  endDate: null,
  ...extra,
});

describe("schedule", () => {
  it("clamps a monthly date to short months and keeps the day after them", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(scheduleDates(rule("month", "2026-01-31"), "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("repeats by step and stops at the end date", () => {
    expect(
      scheduleDates(
        rule("week", "2026-11-02", { step: 2, endDate: "2026-12-01" }),
        "2026-11-01",
        "2027-01-01",
      ),
    ).toEqual(["2026-11-02", "2026-11-16", "2026-11-30"]);
    expect(scheduleDates(rule(null, "2026-11-20"), "2026-11-18", "2027-01-01")).toEqual([
      "2026-11-20",
    ]);
    expect(scheduleDates(rule(null, "2026-11-10"), "2026-11-18", "2027-01-01")).toEqual([]);
  });

  it("brings a reminder's markers from today on in line with it, leaving history alone", () => {
    if (!rent) {
      throw new Error("no rent reminder");
    }
    const edited = { ...rent, outcome: 200_000 };
    const changes = saveReminderChanges(edited, markers, TODAY);
    const written = changes.reminderMarker ?? [];
    // the planned December marker keeps its id and takes the new amount
    expect(written.find((mk) => mk.id === demoIds.marker.rent2)?.outcome).toBe(200_000);
    // a year ahead, monthly, nothing before today
    expect(written.length).toBe(12);
    expect(written.every((mk) => mk.date >= TODAY && mk.outcome === 200_000)).toBe(true);
    expect(changes.deletion).toEqual([]);
  });

  it("ends a plan that has recorded operations instead of deleting it", () => {
    if (!rent) {
      throw new Error("no rent reminder");
    }
    const changes = deleteReminderChanges(rent, markers, TODAY);
    expect(changes.reminder?.[0]?.endDate).toBe("2026-11-17");
    expect(changes.deletion?.map((x) => x.id)).toEqual([demoIds.marker.rent2]);
    const fresh = { ...rent, id: "new" };
    expect(deleteReminderChanges(fresh, [], TODAY).deletion?.map((x) => x.object)).toEqual([
      "reminder",
    ]);
  });

  it("starts saving a planned operation from its legs, dated today when planned for later", () => {
    const marker = markers.find((mk) => mk.id === demoIds.marker.rent2);
    if (!marker) {
      throw new Error("no marker");
    }
    expect(recordingOf(marker, TODAY)).toMatchObject({ outcome: 180_000, date: TODAY });
    expect(recordingOf(marker, marker.date)).toMatchObject({ date: marker.date });
  });

  it("starts a plan from a repeating transaction, recorded as its first operation", () => {
    const base = d.transaction?.[0];
    if (!base) {
      throw new Error("no transaction");
    }
    const changes = repeatChanges({ ...base, date: TODAY }, "month", TODAY);
    const [first, ...rest] = changes.reminderMarker ?? [];
    expect(changes.reminder?.[0]?.startDate).toBe(TODAY);
    expect(first).toMatchObject({ date: TODAY, state: "processed" });
    expect(changes.transaction?.[0]?.reminderMarker).toBe(first?.id);
    // the next ones a year ahead, planned, none on the recorded day
    expect(rest.map((mk) => mk.state)).toEqual(Array(12).fill("planned"));
    expect(rest[0]?.date).toBe("2026-12-18");

    // a day ahead is only planned
    const ahead = repeatChanges({ ...base, date: "2026-11-25" }, "week", TODAY);
    expect(ahead.transaction).toBeUndefined();
    expect(ahead.reminderMarker?.[0]).toMatchObject({ date: "2026-11-25", state: "planned" });
  });

  it("plans a transaction dated ahead instead of recording it", () => {
    const base = d.transaction?.[0];
    const marker = markers.find((mk) => mk.id === demoIds.marker.rent2);
    if (!base || !marker) {
      throw new Error("no fixture row");
    }
    // past the horizon it still gets its marker
    const row = { ...base, date: "2028-01-05" };

    const added = aheadChanges(row, TODAY);
    expect(added.transaction).toBeUndefined();
    expect(added.reminder?.[0]).toMatchObject({ interval: null, endDate: row.date });
    expect(added.reminderMarker).toMatchObject([{ date: row.date, state: "planned" }]);

    // an edited row is deleted; a plan being recorded moves rather than doubles
    const reminders = d.reminder ?? [];
    const moved = aheadChanges(row, TODAY, { marker, reminders, markers }, base);
    expect(moved.reminder).toBeUndefined();
    expect(moved.reminderMarker).toMatchObject([
      { id: marker.id, date: row.date, state: "planned" },
      // the series does not refill the day it left
      { date: marker.date, state: "deleted" },
    ]);
    expect(moved.transaction).toMatchObject([{ id: base.id, deleted: true }]);
  });

  it("edits a single occurrence without touching its series and keeps the vacated date skipped", () => {
    if (!rent) {
      throw new Error("no rent reminder");
    }
    const marker = markers.find((mk) => mk.id === demoIds.marker.rent2);
    if (!marker) {
      throw new Error("no marker");
    }

    // Changing only details keeps the marker on its date with no extra tombstone.
    const repriced = saveMarkerChanges(
      marker,
      rent,
      { ...marker, outcome: 195_000 },
      markers,
      () => "tombstone-1",
    );
    expect(repriced.reminder).toBeUndefined();
    expect(repriced.reminderMarker).toEqual([{ ...marker, outcome: 195_000 }]);

    // Moving the date marks the original slot deleted so the series does not refill it.
    const moved = saveMarkerChanges(
      marker,
      rent,
      { ...marker, date: "2026-12-28" },
      markers,
      () => "tombstone-2",
    );
    expect(moved.reminder).toBeUndefined();
    expect(moved.reminderMarker).toEqual([
      { ...marker, date: "2026-12-28" },
      { ...marker, id: "tombstone-2", state: "deleted" },
    ]);

    // A second move from a slot that already has a deleted marker does not duplicate it.
    const existing = [
      ...markers,
      { ...marker, id: "already-deleted", date: marker.date, state: "deleted" },
    ];
    const noDup = saveMarkerChanges(
      marker,
      rent,
      { ...marker, date: "2026-12-29" },
      existing,
      () => "tombstone-3",
    );
    expect(noDup.reminderMarker).toEqual([{ ...marker, date: "2026-12-29" }]);

    // A one-off keeps its reminder aligned with the marker.
    const oneOff = {
      ...rent,
      interval: null,
      step: 0,
      startDate: marker.date,
      endDate: marker.date,
    };
    const updatedOneOff = saveMarkerChanges(marker, oneOff, { ...marker, date: "2026-12-30" }, []);
    expect(updatedOneOff.reminder?.[0]).toMatchObject({
      id: oneOff.id,
      startDate: "2026-12-30",
      endDate: "2026-12-30",
    });
    expect(updatedOneOff.reminderMarker).toEqual([{ ...marker, date: "2026-12-30" }]);
  });

  it("keeps a one-off's one marker with it, wherever its day is", () => {
    const template = markers.find((mk) => mk.id === demoIds.marker.rent2);
    if (!rent || !template) {
      throw new Error("no rent reminder");
    }
    const on = (date: string, interval: string | null = null) => ({
      ...rent,
      id: "one-off",
      interval,
      step: interval === null ? 0 : 1,
      startDate: date,
      endDate: interval === null ? date : null,
      outcome: 250,
    });
    const at = (date: string) => ({ ...template, id: "its-marker", reminder: "one-off", date });
    const missed = "2026-11-16";
    const far = "2028-05-18";

    // a new one shows though its day is past, or beyond the horizon
    for (const date of [missed, far]) {
      expect(saveReminderChanges(on(date), [], TODAY).reminderMarker).toMatchObject([
        { date, state: "planned" },
      ]);
    }
    // edited on its day, its marker takes the change
    for (const date of [missed, far]) {
      const edited = saveReminderChanges(on(date), [at(date)], TODAY, on(date));
      expect(edited.reminderMarker).toMatchObject([{ id: "its-marker", date, outcome: 250 }]);
      expect(edited.deletion).toEqual([]);
    }
    // moved, it is not left behind
    const moved = saveReminderChanges(on("2026-12-05"), [at(missed)], TODAY, on(missed));
    expect(moved.reminderMarker).toMatchObject([{ date: "2026-12-05" }]);
    expect(moved.deletion?.map((x) => x.id)).toEqual(["its-marker"]);
    // made to repeat, the missed one becomes the first of the series
    const series = saveReminderChanges(on(missed, "month"), [at(missed)], TODAY, on(missed));
    expect(series.reminderMarker?.[0]).toMatchObject({ id: "its-marker", outcome: 250 });
    expect(series.reminderMarker?.[1]?.date).toBe("2026-12-16");
    expect(series.deletion).toEqual([]);

    // a series that missed a day and stops repeating is only the day it was given
    const next = { ...at("2026-12-16"), id: "next-marker" };
    const stopped = on("2026-12-16");
    const left = [at(missed), next];
    const single = saveReminderChanges(stopped, left, TODAY, on(missed, "month"));
    expect(single.reminderMarker).toMatchObject([{ id: "next-marker", date: "2026-12-16" }]);
    expect(single.deletion?.map((x) => x.id)).toEqual(["its-marker"]);
    // and where both were left, its form opens on that day
    expect(planTransaction(stopped, left)).toMatchObject({ date: "2026-12-16" });

    // recorded with a day ahead, its reminder goes with it
    const base = d.transaction?.[0];
    if (!base) {
      throw new Error("no transaction");
    }
    const ahead = aheadChanges({ ...base, date: "2026-12-05" }, TODAY, {
      marker: at(missed),
      reminders: [on(missed)],
      markers: [at(missed)],
    });
    expect(ahead.reminder).toMatchObject([{ startDate: "2026-12-05", endDate: "2026-12-05" }]);
    expect(ahead.reminderMarker).toMatchObject([{ id: "its-marker", date: "2026-12-05" }]);
  });

  it("skips and restores a single occurrence", () => {
    const marker = markers.find((mk) => mk.id === demoIds.marker.rent2);
    if (!marker) {
      throw new Error("no marker");
    }
    expect(skipMarkerChanges(marker)).toEqual({
      reminderMarker: [{ ...marker, state: "deleted" }],
    });
    expect(restoreMarkerChanges(marker)).toEqual({
      reminderMarker: [{ ...marker, state: "planned" }],
    });
  });
});
