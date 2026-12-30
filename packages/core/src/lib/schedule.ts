import { shiftDate } from "#/lib/rates.ts";
import { deletionRow } from "#/shared/api/zenmoney/replica.ts";
import type { Reminder, ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { DiffPayload } from "#/shared/api/zenmoney/schema.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Planned operations as ZenMoney keeps them: a reminder is the rule (legs, interval, dates), its
// markers are the dated operations it plans. The server does not make markers; every client
// writes them itself, about a year ahead (ZenMoney's own apps keep that horizon and extend it as
// time passes, for plans made here too). A marker is `planned`, `processed` (a transaction was
// made from it) or `deleted` (that occurrence was skipped).

export type Repeat = "once" | "day" | "week" | "month" | "year";
export const REPEATS: ReadonlyArray<Repeat> = ["once", "day", "week", "month", "year"];

/** How far ahead markers are written, as ZenMoney's apps do. */
export const HORIZON_DAYS = 366;

export const repeatOf = (r: Pick<Reminder, "interval">): Repeat =>
  r.interval === "day" || r.interval === "week" || r.interval === "month" || r.interval === "year"
    ? r.interval
    : "once";

const pad = (n: number) => String(n).padStart(2, "0");

/** The same day `months` later, clamped to the month's last day, as ZenMoney's reminders do. */
export function addMonths(date: string, months: number): string {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(d, last))}`;
}

/** The reminder's dates in [from, until], both inclusive, in order. */
export function scheduleDates(
  r: Pick<Reminder, "interval" | "step" | "points" | "startDate" | "endDate">,
  from: string,
  until: string,
): Array<string> {
  const last = r.endDate !== null && r.endDate < until ? r.endDate : until;
  const repeat = repeatOf(r);
  if (repeat === "once") {
    return r.startDate >= from && r.startDate <= last ? [r.startDate] : [];
  }
  const step = Math.max(1, r.step ?? 1);
  const points = r.points && r.points.length > 0 ? [...r.points].sort((a, b) => a - b) : [0];
  const at = (n: number) =>
    repeat === "day"
      ? shiftDate(r.startDate, n)
      : repeat === "week"
        ? shiftDate(r.startDate, n * 7)
        : addMonths(r.startDate, repeat === "month" ? n : n * 12);
  const dates: Array<string> = [];
  for (let k = 0; ; k++) {
    const first = at(k * step);
    if (first > last) {
      break;
    }
    for (const p of points) {
      const date = at(k * step + p);
      if (date >= from && date <= last) {
        dates.push(date);
      }
    }
  }
  return dates;
}

/** A marker of a reminder on a date: the reminder's legs, planned. */
export const markerOf = (
  r: Reminder,
  date: string,
  id: string = crypto.randomUUID(),
): ReminderMarker => ({
  id,
  changed: 0,
  user: r.user,
  incomeInstrument: r.incomeInstrument,
  incomeAccount: r.incomeAccount,
  income: r.income,
  outcomeInstrument: r.outcomeInstrument,
  outcomeAccount: r.outcomeAccount,
  outcome: r.outcome,
  tag: r.tag,
  merchant: r.merchant,
  payee: r.payee,
  comment: r.comment,
  date,
  reminder: r.id,
  state: "planned",
  notify: r.notify,
  isForecast: false,
});

// If an occurrence moved off a date and later moved back, a planned marker sits beside the
// deleted slot marker on the same day: processed wins over planned, planned over deleted.
const rank = (state: string) => (state === "processed" ? 2 : state === "planned" ? 1 : 0);

/**
 * What saving a new or edited reminder writes: the reminder, and its markers from today on brought
 * in line with it. A planned marker on a date the rule still has takes the new legs and keeps its
 * id; one the rule no longer has is deleted; a date with no marker gets one. Markers before today
 * (overdue ones included) and processed or skipped ones are history and stay as they are.
 *
 * A one-off is only its day, so that day keeps its marker however far off or overdue it is, or the
 * plan would be nowhere to see, and it has no other: the ones a series missed go when it stops
 * repeating. One that was a one-off (`before`) takes its overdue marker with it.
 */
export function saveReminderChanges(
  reminder: Reminder,
  markers: ReadonlyArray<ReminderMarker>,
  today: string,
  before?: Reminder,
): DiffPayload {
  const once = repeatOf(reminder) === "once";
  const wasOnce = before !== undefined && repeatOf(before) === "once";
  const own = markers.filter(
    (mk) => mk.reminder === reminder.id && (mk.date >= today || once || wasOnce),
  );
  const byDate = new Map<string, ReminderMarker>();
  for (const mk of own) {
    const prev = byDate.get(mk.date);
    if (prev === undefined || rank(mk.state) > rank(prev.state)) {
      byDate.set(mk.date, mk);
    }
  }
  const ahead = once ? [] : scheduleDates(reminder, today, shiftDate(today, HORIZON_DAYS));
  const dates = once || wasOnce ? [...new Set([reminder.startDate, ...ahead])] : ahead;
  const wanted = new Set(dates);
  const reminderMarker = dates.flatMap((date) => {
    const existing = byDate.get(date);
    if (existing === undefined) {
      return [markerOf(reminder, date)];
    }
    // a one-off put on a day that was skipped is wanted there after all
    return existing.state === "planned" || (once && existing.state !== "processed")
      ? [markerOf(reminder, date, existing.id)]
      : [];
  });
  const deletion = own.flatMap((mk) =>
    mk.state === "planned" && !wanted.has(mk.date)
      ? [deletionRow("reminderMarker", mk.id, mk.user)]
      : [],
  );
  return { reminder: [reminder], reminderMarker, deletion };
}

const planLegs = (t: Transaction) => ({
  incomeInstrument: t.incomeInstrument,
  incomeAccount: t.incomeAccount ?? "",
  income: t.income,
  outcomeInstrument: t.outcomeInstrument,
  outcomeAccount: t.outcomeAccount ?? "",
  outcome: t.outcome,
  tag: t.tag,
  merchant: t.merchant,
  payee: t.payee,
  comment: t.comment,
});

/**
 * A new transaction saved to repeat (the editor's Repeat): the plan it starts on its date, written
 * as a plan made in the plan editor is. The transaction is recorded when its day has come, and is
 * the plan's first operation: that marker is written processed, tied to it. One dated ahead is only
 * planned. "once" is for one dated ahead: a single planned operation.
 */
export function repeatChanges(
  transaction: Transaction,
  repeat: Repeat,
  today: string,
): Pick<DiffPayload, "reminder" | "reminderMarker" | "transaction"> {
  const reminder: Reminder = {
    id: crypto.randomUUID(),
    changed: 0,
    user: transaction.user,
    ...planLegs(transaction),
    interval: repeat === "once" ? null : repeat,
    step: repeat === "once" ? 0 : 1,
    points: [0],
    startDate: transaction.date,
    endDate: repeat === "once" ? transaction.date : null,
    notify: true,
  };
  const recorded = transaction.date <= today;
  // a one-off keeps its marker however far ahead it is, or it would be nowhere to see
  const until = repeat === "once" ? transaction.date : shiftDate(today, HORIZON_DAYS);
  const planned = scheduleDates(reminder, today, until).flatMap((date) =>
    !recorded || date !== transaction.date ? [markerOf(reminder, date)] : [],
  );
  if (!recorded) {
    return { reminder: [reminder], reminderMarker: planned };
  }
  const first: ReminderMarker = { ...markerOf(reminder, transaction.date), state: "processed" };
  return {
    reminder: [reminder],
    reminderMarker: [first, ...planned],
    transaction: [{ ...transaction, reminderMarker: first.id }],
  };
}

/**
 * A transaction dated ahead has not happened, so it is saved as a plan: the planned operation it was
 * recording, moved to that day as editing it does, else a one-off. `saved`, the row being edited, is deleted.
 */
export function aheadChanges(
  transaction: Transaction,
  today: string,
  planned?: {
    readonly marker: ReminderMarker;
    readonly reminders: ReadonlyArray<Reminder>;
    readonly markers: ReadonlyArray<ReminderMarker>;
  },
  saved?: Transaction,
): DiffPayload {
  const plan = planned
    ? saveMarkerChanges(
        planned.marker,
        planned.reminders.find((r) => r.id === planned.marker.reminder),
        { ...planned.marker, ...planLegs(transaction), date: transaction.date },
        planned.markers,
      )
    : repeatChanges(transaction, "once", today);
  return { ...plan, ...(saved && { transaction: [{ ...saved, deleted: true }] }) };
}

/**
 * What deleting a plan writes. A plan nothing was ever recorded from goes with all its markers. One
 * with operations made from it ends yesterday and loses its planned markers, so those operations
 * keep the plan they came from.
 */
export function deleteReminderChanges(
  reminder: Reminder,
  markers: ReadonlyArray<ReminderMarker>,
  today: string,
): DiffPayload {
  const own = markers.filter((mk) => mk.reminder === reminder.id);
  if (!own.some((mk) => mk.state === "processed")) {
    return {
      deletion: [
        ...own.map((mk) => deletionRow("reminderMarker", mk.id, mk.user)),
        deletionRow("reminder", reminder.id, reminder.user),
      ],
    };
  }
  const yesterday = shiftDate(today, -1);
  return {
    reminder: [
      {
        ...reminder,
        endDate: yesterday < reminder.startDate ? reminder.startDate : yesterday,
      },
    ],
    deletion: own.flatMap((mk) =>
      mk.state === "planned" ? [deletionRow("reminderMarker", mk.id, mk.user)] : [],
    ),
  };
}

/** A marker (or a plan) as the transaction it plans, for showing it as one and for recording it. */
export function transactionOf(
  marker: ReminderMarker | Reminder,
  date: string,
  id: string = marker.id,
): Transaction {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    user: marker.user,
    created: now,
    changed: now,
    deleted: false,
    hold: null,
    viewed: true,
    source: null,
    qrCode: null,
    originalPayee: null,
    incomeBankID: null,
    outcomeBankID: null,
    mcc: null,
    latitude: null,
    longitude: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    incomeInstrument: marker.incomeInstrument,
    incomeAccount: marker.incomeAccount,
    income: marker.income,
    outcomeInstrument: marker.outcomeInstrument,
    outcomeAccount: marker.outcomeAccount,
    outcome: marker.outcome,
    tag: marker.tag,
    merchant: marker.merchant,
    payee: marker.payee,
    comment: marker.comment,
    date,
    reminderMarker: "reminder" in marker ? marker.id : null,
  };
}

/**
 * What a plan's form starts from: a one-off is its planned marker, which is what the schedule shows
 * and which another client may have changed or moved without its reminder; a series is its rule.
 */
export function planTransaction(
  reminder: Reminder,
  markers: ReadonlyArray<ReminderMarker>,
): Transaction {
  const marker =
    repeatOf(reminder) === "once"
      ? markers
          .filter((mk) => mk.reminder === reminder.id && mk.state === "planned")
          // more than one is left by a client that did not clear up: the plan's own day is the one meant
          .sort(
            (a, b) => Number(b.date === reminder.startDate) - Number(a.date === reminder.startDate),
          )
          .at(0)
      : undefined;
  return marker ? transactionOf(marker, marker.date) : transactionOf(reminder, reminder.startDate);
}

/**
 * A planned operation as the transaction that saving it starts from, in the editor: the marker's
 * legs, dated as planned when that day has come, else today, as it happens now.
 */
export const recordingOf = (marker: ReminderMarker, today: string): Transaction =>
  transactionOf(marker, marker.date <= today ? marker.date : today);

/** Skipping one occurrence: ZenMoney keeps it as a `deleted` marker so the rule does not plan it again. */
export const skipMarkerChanges = (marker: ReminderMarker): DiffPayload => ({
  reminderMarker: [{ ...marker, state: "deleted" }],
});

/** Undoing a skipped occurrence: restores the marker to `planned`. */
export const restoreMarkerChanges = (marker: ReminderMarker): DiffPayload => ({
  reminderMarker: [{ ...marker, state: "planned" }],
});

/**
 * Saving a single edited planned occurrence. For a one-off, its reminder follows the marker. For a
 * recurring series, only this marker changes; if its date moved, the slot it left stays taken as a
 * `deleted` marker so neither ZenMoney nor editing the series puts a planned operation back there.
 */
export function saveMarkerChanges(
  marker: ReminderMarker,
  reminder: Reminder | undefined,
  next: ReminderMarker,
  markers: ReadonlyArray<ReminderMarker>,
  id: () => string = () => crypto.randomUUID(),
): DiffPayload {
  if (reminder !== undefined && repeatOf(reminder) === "once") {
    return {
      reminder: [
        {
          ...reminder,
          incomeInstrument: next.incomeInstrument,
          incomeAccount: next.incomeAccount,
          income: next.income,
          outcomeInstrument: next.outcomeInstrument,
          outcomeAccount: next.outcomeAccount,
          outcome: next.outcome,
          tag: next.tag,
          merchant: next.merchant,
          payee: next.payee,
          comment: next.comment,
          startDate: next.date,
          endDate: next.date,
        },
      ],
      reminderMarker: [next],
    };
  }
  const moved = next.date !== marker.date;
  const slotTaken =
    !moved ||
    markers.some(
      (mk) =>
        mk.reminder === marker.reminder &&
        mk.id !== marker.id &&
        mk.date === marker.date &&
        mk.state !== "planned",
    );
  return {
    reminderMarker: slotTaken ? [next] : [next, { ...marker, id: id(), state: "deleted" }],
  };
}
