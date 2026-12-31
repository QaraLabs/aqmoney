// Planned operations. Other clients' service reminders and their markers never appear here, and the replica refuses
// to write them.
import { useMutation } from "@tanstack/react-query";

import { isUndated } from "#/lib/ledger.ts";
import { compareDates } from "#/lib/month.ts";
import { shared } from "#/lib/shared.ts";

import type { Replica } from "./replica.ts";
import { rowsResult, useRows } from "./rows.ts";
import type { DiffPayload, Reminder, ReminderMarker, Transaction } from "./schema.ts";
import { useReplica } from "./session.ts";

export type { Reminder, ReminderMarker };

export const useReminders = () => rowsResult(useRows((all) => all.reminder));

const byDate = shared(
  (rows: ReadonlyArray<ReminderMarker>, from: string | undefined, to: string | undefined) =>
    rows
      .filter((m) => (from === undefined || m.date >= from) && (to === undefined || m.date < to))
      .sort((a, b) => compareDates(a.date, b.date)),
);

/** Markers dated in [from, to) when given, by date. */
export function useReminderMarkers({ from, to }: { from?: string; to?: string } = {}) {
  const rows = useRows((all) => all.reminderMarker);
  return rowsResult(rows && byDate(rows, from, to));
}

/**
 * Saves a planned-operation change as one batch: a reminder with its markers, a marker recorded as a transaction,
 * deletions. One batch, so ZenMoney never sees a marker without its reminder or a recorded marker without its row.
 */
export function useSavePlan() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (
      changes: Pick<
        DiffPayload,
        "reminder" | "reminderMarker" | "transaction" | "merchant" | "deletion"
      >,
    ) => replica().save(changes),
  });
}

export function recordedOccurrenceChanges(transaction: Transaction, marker: ReminderMarker) {
  return {
    transaction: [{ ...transaction, reminderMarker: marker.id }],
    reminderMarker: [{ ...marker, state: "processed" }],
  };
}

export function canLinkToPlan(transaction: Transaction): boolean {
  return !transaction.deleted && !isUndated(transaction) && transaction.reminderMarker === null;
}

export async function linkPlanTransaction(
  replica: Replica,
  markerId: string,
  transactionId: string,
) {
  // Read the visible rows at save time, including any optimistic changes or offline saves.
  const marker = replica.collections.reminderMarker.get(markerId);
  const transaction = replica.collections.transaction.get(transactionId);
  if (marker?.state !== "planned" || !transaction || !canLinkToPlan(transaction)) {
    throw new Error("The occurrence or transaction is no longer available to link");
  }
  await replica.save(recordedOccurrenceChanges(transaction, marker));
}

export function useLinkPlanTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: ({ markerId, transactionId }: { markerId: string; transactionId: string }) =>
      linkPlanTransaction(replica(), markerId, transactionId),
  });
}
