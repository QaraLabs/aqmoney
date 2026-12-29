// The rows that point at a category or a payee by id: transactions, planned-operation rules (reminders) and their
// occurrences (markers). Deleting or merging a category or a payee rewrites them in the same save as the deletion,
// so no live row is left pointing at an id that no longer exists, and a refused save rolls all of it back together.
import type { Collections } from "./replica.ts";
import type { DiffPayload, Reminder, ReminderMarker, Transaction } from "./schema.ts";

export interface Referrers {
  readonly transaction: ReadonlyArray<Transaction>;
  readonly reminder: ReadonlyArray<Reminder>;
  readonly reminderMarker: ReadonlyArray<ReminderMarker>;
}

/**
 * What the app shows now, unanswered saves included: another client's service reminders and their markers are never
 * among them.
 */
export function referrersOf(
  collections: Pick<Collections, "transaction" | "reminder" | "reminderMarker">,
): Referrers {
  return {
    transaction: collections.transaction.toArray,
    reminder: collections.reminder.toArray,
    reminderMarker: collections.reminderMarker.toArray,
  };
}

/** The fields a category or payee rewrite may change. */
export type ReferenceFields = Pick<Transaction, "tag" | "merchant" | "payee">;

export type Rewrites = Pick<DiffPayload, "transaction" | "reminder" | "reminderMarker">;

/**
 * Every row `edit` changes, whole, with its patch applied. `edit` returns undefined for a row it leaves alone. A
 * soft-deleted transaction is left as it is: it counts nowhere, and once restored a category deleted meanwhile reads as none.
 */
export function rewriteReferences(
  referrers: Referrers,
  edit: (row: ReferenceFields) => Partial<ReferenceFields> | undefined,
): Rewrites {
  const apply = <T extends ReferenceFields>(rows: ReadonlyArray<T>): Array<T> =>
    rows.flatMap((row) => {
      const patch = edit(row);
      return patch ? [{ ...row, ...patch }] : [];
    });
  const out: Rewrites = {};
  const transaction = apply(referrers.transaction.filter((t) => !t.deleted));
  const reminder = apply(referrers.reminder);
  const reminderMarker = apply(referrers.reminderMarker);
  if (transaction.length > 0) {
    out.transaction = transaction;
  }
  if (reminder.length > 0) {
    out.reminder = reminder;
  }
  if (reminderMarker.length > 0) {
    out.reminderMarker = reminderMarker;
  }
  return out;
}
