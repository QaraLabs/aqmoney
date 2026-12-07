// Scheduled payments: list_scheduled_transactions, upsert_scheduled_transactions and
// delete_scheduled_transactions.
//
// A schedule is a reminder with an interval, and a scheduled transaction is a reminder marker. A
// one-off scheduled transaction is the marker of its own reminder without an interval, shown with
// scheduleId null.
import { randomUUID } from "node:crypto";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Entities from "../sync/entities.ts";
import { isCalendarDate } from "../sync/validation.ts";
import {
  absent,
  addDays,
  batch,
  creationRequest,
  date,
  dateOfDay,
  dayNumber,
  dayOfMonth,
  decode,
  fail,
  Flag,
  pageOf,
  Text,
  Texts,
} from "./arguments.ts";
import { type Call, kinds } from "./Ledger.ts";
import { compare } from "./text.ts";
import {
  applyOperation,
  filterFields,
  type Legs,
  legsOf,
  operationFields,
  operationOut,
  parseFilter,
  passes,
  references,
} from "./transactions.ts";

const scheduleOut = (call: Call, reminder: Entities.Reminder) => {
  const offsets = (reminder.points ?? []).map(Math.trunc);
  return {
    id: reminder.id,
    startDate: reminder.startDate,
    endDate: reminder.endDate,
    recurrence:
      reminder.interval === null || reminder.step === null
        ? null
        : {
            unit: reminder.interval,
            length: reminder.step,
            dayOffsets: offsets.length === 0 ? [0] : offsets,
          },
    ...operationOut(call, reminder),
    notify: reminder.notify,
  };
};

const scheduledOut = (
  call: Call,
  marker: Entities.ReminderMarker,
  reminder: Entities.Reminder | undefined,
  transactionIds: ReadonlyArray<string> = [],
) => ({
  id: marker.id,
  scheduleId: reminder !== undefined && reminder.interval !== null ? reminder.id : null,
  date: marker.date,
  state: marker.state,
  ...operationOut(call, marker),
  transactionIds,
});

// ---- the payments of a schedule ----

/** The dates of a schedule within [from, to] and its own start and end. */
export const occurrences = (
  reminder: Pick<Entities.Reminder, "startDate" | "endDate" | "interval" | "step" | "points">,
  from: string,
  to: string,
): ReadonlyArray<string> => {
  const { interval, step, startDate } = reminder;
  if (interval === null || step === null || step < 1 || !isCalendarDate(startDate)) return [];
  const last = reminder.endDate !== null && reminder.endDate < to ? reminder.endDate : to;
  const first = from < startDate ? startDate : from;
  if (first > last) return [];
  const start = dayNumber(startDate);
  const [year, month, day] = startDate.split("-").map(Number);
  // The k-th period's day; a month keeps the start's day, clamped: 31 January + 1 month is the
  // last day of February.
  const base = (k: number): number | undefined =>
    interval === "day"
      ? start + k * step
      : interval === "week"
        ? start + 7 * k * step
        : interval === "month" || interval === "year"
          ? dayNumber(
              dayOfMonth(
                year ?? 0,
                (month ?? 1) + (interval === "year" ? 12 : 1) * k * step,
                day ?? 1,
              ),
            )
          : undefined;
  const offsets = reminder.points === null || reminder.points.length === 0 ? [0] : reminder.points;
  // Days and weeks are counted from just before `first`, not from the start.
  const period = interval === "week" ? step * 7 : step;
  const skipped =
    interval === "day" || interval === "week"
      ? Math.max(0, Math.trunc((dayNumber(first) - start) / period) - 1)
      : 0;
  const dates = new Set<string>();
  for (let k = skipped; ; k++) {
    const at = base(k);
    if (at === undefined || dateOfDay(at) > last) break;
    for (const offset of offsets) {
      const found = dateOfDay(at + Math.trunc(offset));
      if (found >= first && found <= last) dates.add(found);
    }
  }
  return [...dates].sort();
};

/** How far ahead payments exist: one year from today. */
const horizon = (call: Call): string => {
  const day = new Date(call.now * 1000);
  day.setUTCFullYear(day.getUTCFullYear() + 1);
  return day.toISOString().slice(0, 10);
};

// The ids are random: two concurrent top-ups of one schedule could both add a date. The database
// runs one write at a time, so that needs two calls reading before either writes.
const newMarker = (
  call: Call,
  reminder: Entities.Reminder,
  day: string,
): Entities.ReminderMarker => ({
  ...Entities.newReminderMarker,
  id: randomUUID(),
  user: call.space,
  changed: call.now,
  ...legsOf(reminder),
  notify: reminder.notify,
  reminder: reminder.id,
  date: day,
  state: "planned",
});

const markersOf = (call: Call, reminder: string) =>
  call.where(kinds.reminderMarker, "reminder", [reminder]);

/**
 * Extends the schedules made through the tools: payments for the dates after the last existing
 * one, from today through one year ahead or the schedule's end. A second run finds the dates
 * taken. Whether ZenMoney extends the schedules of other clients is not known; they are left
 * alone, since those clients push their own payments.
 */
const topUp = Effect.fnUntraced(function* (call: Call) {
  const added: Array<Entities.ReminderMarker> = [];
  for (const id of yield* call.schedules) {
    const reminder = yield* call.get(kinds.reminder, id);
    if (reminder === undefined || reminder.interval === null) continue;
    const from = (yield* markersOf(call, id))
      .map((marker) => addDays(marker.date, 1))
      .reduce((latest, next) => (next > latest ? next : latest), call.today);
    for (const day of occurrences(reminder, from, horizon(call))) {
      added.push(newMarker(call, reminder, day));
    }
  }
  yield* call.push({ reminderMarker: added });
});

// ---- list_scheduled_transactions ----

const listArguments = decode(Schema.Struct({ ...filterFields, state: absent(Text) }));

const states = new Map([
  ["", ["planned"]],
  ["planned", ["planned"]],
  ["processed", ["processed"]],
  ["all", ["planned", "processed"]],
]);

export const listScheduledTransactions = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* listArguments(args);
  const filter = yield* parseFilter(input);
  const wanted = states.get(input.state ?? "");
  if (wanted === undefined) return yield* fail("state: planned, processed or all");
  yield* topUp(call);
  const reminders = new Map(
    (yield* call.all(kinds.reminder)).map((reminder) => [reminder.id, reminder]),
  );
  const linked = Map.groupBy(
    (yield* call.all(kinds.transaction)).filter(
      (transaction) => !transaction.deleted && transaction.reminderMarker !== null,
    ),
    (transaction) => transaction.reminderMarker,
  );
  const found = (yield* call.dated(kinds.reminderMarker, filter.from, filter.to))
    .filter((marker) => wanted.includes(marker.state))
    .map((marker) => ({
      legs: marker,
      out: scheduledOut(
        call,
        marker,
        reminders.get(marker.reminder),
        linked.get(marker.id)?.map((transaction) => transaction.id),
      ),
    }))
    .filter(({ legs, out }) => passes(filter, legs, out))
    .map(({ out }) => out)
    .sort((a, b) => compare(b.date, a.date) || compare(b.id, a.id));
  const { rows, nextCursor } = pageOf(filter.ascending ? found.reverse() : found, filter.page);
  const schedules = [...new Set(rows.flatMap((row) => row.scheduleId ?? []))].flatMap((id) => {
    const reminder = reminders.get(id);
    return reminder === undefined ? [] : [scheduleOut(call, reminder)];
  });
  return {
    data: rows,
    references: {
      ...(yield* references(call, [...rows, ...schedules])),
      schedules: Object.fromEntries(schedules.map((schedule) => [schedule.id, schedule])),
    },
    nextCursor,
  };
});

// ---- upsert_scheduled_transactions ----

const sameList = <T>(a: ReadonlyArray<T> | null, b: ReadonlyArray<T> | null): boolean =>
  (a ?? []).length === (b ?? []).length && (a ?? []).every((item, i) => item === (b ?? [])[i]);

const sameMoney = (a: Legs, b: Legs): boolean =>
  (a.incomeAccount ?? "") === (b.incomeAccount ?? "") &&
  (a.outcomeAccount ?? "") === (b.outcomeAccount ?? "") &&
  a.income === b.income &&
  a.outcome === b.outcome;

const sameLabels = (a: Legs, b: Legs): boolean =>
  sameList(a.tag, b.tag) &&
  (a.merchant ?? "") === (b.merchant ?? "") &&
  (a.payee ?? "") === (b.payee ?? "");

const sameTiming = (a: Entities.Reminder, b: Entities.Reminder): boolean =>
  a.startDate === b.startDate &&
  (a.endDate ?? "") === (b.endDate ?? "") &&
  (a.interval ?? "") === (b.interval ?? "") &&
  a.step === b.step &&
  sameList(a.points, b.points);

const ScheduleItem = Schema.Struct({
  id: absent(Text),
  startDate: absent(Text),
  endDate: absent(Text),
  recurrence: absent(
    Schema.Struct({
      unit: absent(Text),
      length: absent(Schema.Int),
      dayOffsets: absent(Schema.Array(Schema.Int)),
    }),
  ),
  notify: absent(Flag),
  ...operationFields,
});

const PaymentItem = Schema.Struct({
  id: absent(Text),
  scheduleId: absent(Text),
  date: absent(Text),
  ...operationFields,
});

const upsertArguments = decode(
  Schema.Struct({
    requestId: absent(Text),
    schedules: absent(Schema.Array(ScheduleItem)),
    scheduledTransactions: absent(Schema.Array(PaymentItem)),
  }),
);

/** The reminder with the item's start, end and recurrence. */
const applyRecurrence = Effect.fnUntraced(function* (
  path: string,
  item: typeof ScheduleItem.Type,
  reminder: Entities.Reminder,
) {
  const startDate =
    item.startDate === undefined
      ? reminder.startDate
      : yield* date(`${path}.startDate`, item.startDate ?? "");
  const endDate =
    item.endDate === undefined
      ? reminder.endDate
      : item.endDate === null
        ? null
        : yield* date(`${path}.endDate`, item.endDate);
  if (endDate !== null && endDate < startDate) {
    return yield* fail(`${path}.endDate: before startDate`);
  }
  if (item.recurrence === undefined) return { ...reminder, startDate, endDate };
  const unit = item.recurrence?.unit ?? "";
  const length = item.recurrence?.length ?? 0;
  if (!["day", "week", "month", "year"].includes(unit)) {
    return yield* fail(`${path}.recurrence.unit: day, week, month or year`);
  }
  if (length < 1 || length > 366) return yield* fail(`${path}.recurrence.length: 1-366`);
  const offsets = item.recurrence?.dayOffsets ?? [];
  for (const offset of offsets) {
    if (offset !== 0 && (unit !== "day" || length % 7 !== 0)) {
      return yield* fail(
        `${path}.recurrence.dayOffsets: nonzero offsets only for unit day with a length divisible by 7`,
      );
    }
    if (offset < 0 || offset >= length) {
      return yield* fail(`${path}.recurrence.dayOffsets: each must be 0..length-1`);
    }
  }
  const points = offsets.length === 0 ? [0] : [...new Set(offsets)].sort((a, b) => a - b);
  return { ...reminder, startDate, endDate, interval: unit, step: length, points };
});

export const upsertScheduledTransactions = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* upsertArguments(args);
  const schedules = yield* batch("schedules", input.schedules, false);
  const payments = yield* batch("scheduledTransactions", input.scheduledTransactions, false);
  if (schedules.length + payments.length === 0) {
    return yield* fail("give schedules or scheduledTransactions");
  }
  const requestId = yield* creationRequest(
    input.requestId,
    [...schedules, ...payments].filter((item) => item.id === undefined).length,
  );
  const until = horizon(call);
  const reminders: Array<Entities.Reminder> = [];
  const markers: Array<Entities.ReminderMarker> = [];
  const deletion: Array<{ readonly object: string; readonly id: string }> = [];
  const managed: Array<string> = [];
  let planChanged = false;
  const scheduleResults: Array<{ readonly status: string; readonly id: string }> = [];
  for (const [i, item] of schedules.entries()) {
    const path = `schedules[${i}]`;
    const create = item.id === undefined;
    const id = create ? call.requestId(requestId, "reminder", i) : (item.id ?? "");
    const stored = yield* call.get(kinds.reminder, id);
    if (create) {
      if (stored !== undefined || (yield* call.tombstoned("reminder", id))) {
        const status = stored !== undefined ? "already_exists" : "already_deleted";
        scheduleResults.push({ status, id });
        continue;
      }
      for (const key of ["startDate", "recurrence"] as const) {
        if (item[key] === undefined) {
          return yield* fail(`${path}.${key}: required to create a schedule`);
        }
      }
    } else if (stored === undefined || stored.interval === null) {
      return yield* fail(`${path}.id: unknown schedule ${id}`);
    }
    const before = stored ?? { ...Entities.newReminder, id, user: call.space };
    const timed = yield* applyRecurrence(path, item, before);
    const { legs } = yield* applyOperation(call, path, item, legsOf(timed), create);
    const reminder: Entities.Reminder = {
      ...timed,
      ...legs,
      notify: item.notify === undefined ? timed.notify : (item.notify ?? false),
      changed: call.now,
    };
    reminders.push(reminder);
    managed.push(id);
    const retimed = create || !sameTiming(before, reminder);
    const wanted = occurrences(reminder, call.today, until);
    const taken = new Set<string>();
    for (const marker of create ? [] : yield* markersOf(call, id)) {
      // What is past or done stays as it is.
      if (marker.state !== "planned" || marker.date < call.today) {
        taken.add(marker.date);
        continue;
      }
      if (retimed && !wanted.includes(marker.date)) {
        deletion.push({ object: "reminderMarker", id: marker.id });
        planChanged = true;
        continue;
      }
      taken.add(marker.date);
      // A payment follows its schedule in what it had not been given a value of its own for.
      const money = sameMoney(marker, before) && !sameMoney(marker, reminder);
      const labels = !sameLabels(marker, reminder);
      const comment = marker.comment === before.comment && marker.comment !== reminder.comment;
      if (!money && !labels && !comment && marker.notify === reminder.notify) continue;
      markers.push({
        ...marker,
        ...(money && {
          income: reminder.income,
          outcome: reminder.outcome,
          incomeAccount: reminder.incomeAccount,
          outcomeAccount: reminder.outcomeAccount,
          incomeInstrument: reminder.incomeInstrument,
          outcomeInstrument: reminder.outcomeInstrument,
        }),
        ...(labels && { tag: reminder.tag, merchant: reminder.merchant, payee: reminder.payee }),
        ...(comment && { comment: reminder.comment }),
        notify: reminder.notify,
        changed: call.now,
      });
      planChanged = true;
    }
    for (const day of wanted) {
      if (taken.has(day)) continue;
      markers.push(newMarker(call, reminder, day));
      planChanged = true;
    }
    scheduleResults.push({ status: create ? "created" : "updated", id });
  }
  const paymentResults: Array<{ readonly status: string; readonly id: string }> = [];
  for (const [i, item] of payments.entries()) {
    const path = `scheduledTransactions[${i}]`;
    const create = item.id === undefined;
    const id = create ? call.requestId(requestId, "reminderMarker", i) : (item.id ?? "");
    const stored = yield* call.get(kinds.reminderMarker, id);
    const day = item.date === undefined ? undefined : yield* date(`${path}.date`, item.date ?? "");
    let marker: Entities.ReminderMarker;
    if (stored !== undefined && !create) {
      if (item.scheduleId !== undefined) return yield* fail(`${path}.scheduleId: only on create`);
      if (stored.state !== "planned") {
        return yield* fail(
          `${path}.id: scheduled transaction ${id} is ${stored.state} and cannot be changed`,
        );
      }
      const reminder = yield* call.get(kinds.reminder, stored.reminder);
      // The sync engine deletes a reminder's markers with it.
      if (reminder === undefined)
        return yield* Effect.die(new Error("A marker without a reminder"));
      const { legs } = yield* applyOperation(call, path, item, legsOf(stored), false);
      marker = {
        ...stored,
        ...legs,
        date: day ?? stored.date,
        // null gives the schedule's comment back.
        comment: item.comment === null ? reminder.comment : legs.comment,
      };
      if (reminder.interval === null) {
        // A one-off: its reminder mirrors the payment.
        reminders.push({
          ...reminder,
          ...legsOf(marker),
          startDate: marker.date,
          endDate: marker.date,
          changed: call.now,
        });
      } else {
        if (!sameLabels(stored, marker)) {
          // What ZenMoney's "detaches" does is not known; ours moves the payment to a one-off
          // schedule of its own.
          const solo: Entities.Reminder = {
            ...Entities.newReminder,
            id: randomUUID(),
            user: call.space,
            changed: call.now,
            ...legsOf(marker),
            notify: marker.notify,
            startDate: marker.date,
            endDate: marker.date,
          };
          reminders.push(solo);
          marker = { ...marker, reminder: solo.id };
        }
        if (marker.reminder !== reminder.id || marker.date !== stored.date) {
          // The slot it left stays taken, so the schedule does not fill it again.
          markers.push({
            ...newMarker(call, reminder, stored.date),
            ...legsOf(stored),
            state: "deleted",
          });
        }
      }
    } else if (!create) {
      return yield* fail(`${path}.id: unknown scheduled transaction ${id}`);
    } else {
      if (stored !== undefined || (yield* call.tombstoned("reminderMarker", id))) {
        const exists = stored !== undefined && stored.state !== "deleted";
        paymentResults.push({ status: exists ? "already_exists" : "already_deleted", id });
        continue;
      }
      if (day === undefined) {
        return yield* fail(`${path}.date: required to create a scheduled transaction`);
      }
      if (item.scheduleId !== undefined) {
        const schedule = item.scheduleId ?? "";
        const reminder = yield* call.get(kinds.reminder, schedule);
        if (reminder === undefined || reminder.interval === null) {
          return yield* fail(`${path}.scheduleId: unknown schedule ${schedule}`);
        }
        const planned = newMarker(call, reminder, day);
        const { legs } = yield* applyOperation(call, path, item, legsOf(planned), false);
        marker = { ...planned, ...legs, id };
      } else {
        const blank: Entities.Reminder = {
          ...Entities.newReminder,
          id: call.requestId(requestId, "reminder-one-off", i),
          user: call.space,
          changed: call.now,
          startDate: day,
          endDate: day,
        };
        const { legs } = yield* applyOperation(call, path, item, legsOf(blank), true);
        const reminder = { ...blank, ...legs };
        reminders.push(reminder);
        marker = { ...newMarker(call, reminder, day), id };
      }
    }
    markers.push({ ...marker, changed: call.now });
    planChanged = true;
    paymentResults.push({ status: create ? "created" : "updated", id });
  }
  yield* call.push({ reminder: reminders, reminderMarker: markers, deletion });
  yield* call.manageSchedules(managed);
  yield* topUp(call);
  return {
    schedules: yield* Effect.forEach(
      scheduleResults,
      Effect.fnUntraced(function* (result) {
        const reminder = yield* call.get(kinds.reminder, result.id);
        return reminder === undefined
          ? result
          : { ...result, schedule: scheduleOut(call, reminder) };
      }),
    ),
    scheduledTransactions: yield* Effect.forEach(
      paymentResults,
      Effect.fnUntraced(function* (result) {
        const marker = yield* call.get(kinds.reminderMarker, result.id);
        if (marker === undefined || marker.state === "deleted") return result;
        const reminder = yield* call.get(kinds.reminder, marker.reminder);
        return { ...result, scheduledTransaction: scheduledOut(call, marker, reminder) };
      }),
    ),
    ...(planChanged && {
      monthlyReportChanged: true,
      note: "Planned payments changed: reread get_monthly_report before showing plans or budgets.",
    }),
  };
});

// ---- delete_scheduled_transactions ----

const deleteArguments = decode(
  Schema.Struct({ schedules: absent(Texts), scheduledTransactions: absent(Texts) }),
);

export const deleteScheduledTransactions = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* deleteArguments(args);
  const schedules = input.schedules ?? [];
  const payments = input.scheduledTransactions ?? [];
  if (schedules.length + payments.length === 0 || schedules.length > 200 || payments.length > 200) {
    return yield* fail("give 1-200 schedules and/or 1-200 scheduledTransactions");
  }
  const reminders: Array<Entities.Reminder> = [];
  const markers: Array<Entities.ReminderMarker> = [];
  const deletion: Array<{ readonly object: string; readonly id: string }> = [];
  /** The reminders this call deletes. */
  const gone = new Set<string>();
  const scheduleResults = [];
  for (const [i, id] of schedules.entries()) {
    const reminder = yield* call.get(kinds.reminder, id);
    if (reminder === undefined || reminder.interval === null) {
      if (!(yield* call.tombstoned("reminder", id))) {
        return yield* fail(`schedules[${i}]: unknown schedule ${id}`);
      }
      scheduleResults.push({ id, status: "already_deleted" });
      continue;
    }
    const own = yield* markersOf(call, id);
    const processed = own.filter((marker) => marker.state === "processed").length;
    if (processed === 0) {
      // Its payments are deleted with it.
      deletion.push({ object: "reminder", id });
      gone.add(id);
      scheduleResults.push({ id, status: "deleted" });
      continue;
    }
    // The schedule stops: planned payments go, and the done ones stay with a schedule that
    // ended yesterday.
    for (const marker of own) {
      if (marker.state === "planned") deletion.push({ object: "reminderMarker", id: marker.id });
    }
    reminders.push({ ...reminder, endDate: addDays(call.today, -1), changed: call.now });
    scheduleResults.push({ id, status: "stopped", processedKept: processed });
  }
  const paymentResults = [];
  for (const [i, id] of payments.entries()) {
    const marker = yield* call.get(kinds.reminderMarker, id);
    if (marker === undefined && !(yield* call.tombstoned("reminderMarker", id))) {
      return yield* fail(`scheduledTransactions[${i}]: unknown scheduled transaction ${id}`);
    }
    if (marker === undefined || marker.state === "deleted" || gone.has(marker.reminder)) {
      paymentResults.push({ id, status: "already_deleted" });
      continue;
    }
    if (marker.state === "processed") {
      return yield* fail(`scheduledTransactions[${i}]: ${id} is processed and cannot be deleted`);
    }
    const reminder = yield* call.get(kinds.reminder, marker.reminder);
    if (reminder !== undefined && reminder.interval === null) {
      // A one-off: without its only payment there is no schedule.
      deletion.push({ object: "reminder", id: reminder.id });
      gone.add(reminder.id);
    } else {
      // The slot stays as a deleted payment, so the schedule does not fill it again.
      markers.push({ ...marker, state: "deleted", changed: call.now });
    }
    paymentResults.push({ id, status: "deleted" });
  }
  yield* call.push({ reminder: reminders, reminderMarker: markers, deletion });
  return {
    schedules: scheduleResults,
    scheduledTransactions: paymentResults,
    monthlyReportChanged: true,
  };
});
