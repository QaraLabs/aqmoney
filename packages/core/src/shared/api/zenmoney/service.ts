// Some ZenMoney clients keep their own settings as reminders with a JSON comment, tied to a dedicated zero-balance
// account. They never produce money movements. This app hides them from every read and refuses every write to them,
// so it can never damage another client's data.
import type { Account, DiffPayload, Reminder, ReminderMarker } from "./schema.ts";

export function isServiceReminder(r: Pick<Reminder, "income" | "outcome" | "comment">): boolean {
  if (r.income !== 1 || r.outcome !== 0 || !r.comment?.startsWith("{")) {
    return false;
  }
  try {
    const data: unknown = JSON.parse(r.comment);
    return (
      typeof data === "object" && data !== null && "type" in data && typeof data.type === "string"
    );
  } catch {
    return false;
  }
}

export interface ServiceIds {
  readonly reminders: ReadonlySet<string>;
  readonly accounts: ReadonlySet<string>;
}

/** Ids of service reminders and of accounts used only by them (zero balance, no regular reminder). */
export function serviceIds(reminders: Iterable<Reminder>, accounts: Iterable<Account>): ServiceIds {
  const service = new Set<string>();
  const used = new Set<string>();
  const regular = new Set<string>();
  for (const r of reminders) {
    if (isServiceReminder(r)) {
      service.add(r.id);
      used.add(r.incomeAccount).add(r.outcomeAccount);
    } else {
      regular.add(r.incomeAccount).add(r.outcomeAccount);
    }
  }
  const ids = new Set<string>();
  for (const a of accounts) {
    if (used.has(a.id) && !regular.has(a.id) && a.balance === 0) {
      ids.add(a.id);
    }
  }
  return { reminders: service, accounts: ids };
}

export const isHiddenAccount = (a: Pick<Account, "id">, ids: ServiceIds) => ids.accounts.has(a.id);
export const isHiddenReminder = (r: Pick<Reminder, "id">, ids: ServiceIds) =>
  ids.reminders.has(r.id);
export const isHiddenMarker = (m: Pick<ReminderMarker, "reminder">, ids: ServiceIds) =>
  ids.reminders.has(m.reminder);

/** A save touched another client's service data. Nothing was applied or sent. */
export class ServiceDataWriteError extends Error {
  readonly object: string;
  readonly id: string;
  constructor(object: string, id: string) {
    super(`Refusing to write ${object} ${id}: it belongs to another client's service data`);
    this.name = "ServiceDataWriteError";
    this.object = object;
    this.id = id;
  }
}

/**
 * Throws ServiceDataWriteError when `changes` would create, change or delete a service reminder, one of its markers,
 * or its data account, or move money on that account. `markers` are the current markers, to resolve a marker id in
 * a deletion to its reminder.
 */
export function assertNoServiceWrite(
  changes: DiffPayload,
  ids: ServiceIds,
  markers: ReadonlyMap<string, Pick<ReminderMarker, "reminder">>,
): void {
  for (const r of changes.reminder ?? []) {
    if (ids.reminders.has(r.id) || isServiceReminder(r)) {
      throw new ServiceDataWriteError("reminder", r.id);
    }
  }
  for (const m of changes.reminderMarker ?? []) {
    const current = markers.get(m.id);
    if (ids.reminders.has(m.reminder) || (current && ids.reminders.has(current.reminder))) {
      throw new ServiceDataWriteError("reminderMarker", m.id);
    }
  }
  for (const a of changes.account ?? []) {
    if (ids.accounts.has(a.id)) {
      throw new ServiceDataWriteError("account", a.id);
    }
  }
  for (const t of changes.transaction ?? []) {
    for (const account of [t.incomeAccount, t.outcomeAccount]) {
      if (account !== null && ids.accounts.has(account)) {
        throw new ServiceDataWriteError("transaction", t.id);
      }
    }
  }
  for (const d of changes.deletion ?? []) {
    const marker = d.object === "reminderMarker" ? markers.get(d.id) : undefined;
    if (
      (d.object === "reminder" && ids.reminders.has(d.id)) ||
      (d.object === "account" && ids.accounts.has(d.id)) ||
      (marker !== undefined && ids.reminders.has(marker.reminder))
    ) {
      throw new ServiceDataWriteError(d.object, d.id);
    }
  }
}
