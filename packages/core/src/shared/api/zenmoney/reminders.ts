// Planned operations. Other clients' service reminders and their markers never appear here, and the replica refuses
// to write them.
import { gte, lt, useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import { isUndated } from "#/lib/ledger.ts";

import type { Replica } from "./replica.ts";
import type { DiffPayload, Reminder, ReminderMarker, Transaction } from "./schema.ts";
import { liveResult, useCollections, useReplica } from "./session.ts";

export type { Reminder, ReminderMarker };

export function useReminders() {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) => (collections ? q.from({ r: collections.reminder }) : undefined),
    }),
  );
}

/** Markers dated in [from, to) when given, by date. */
export function useReminderMarkers({ from, to }: { from?: string; to?: string } = {}) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) => {
        if (!collections) {
          return undefined;
        }
        let markers = q.from({ m: collections.reminderMarker });
        if (from !== undefined) {
          markers = markers.where(({ m }) => gte(m.date, from));
        }
        if (to !== undefined) {
          markers = markers.where(({ m }) => lt(m.date, to));
        }
        return markers.orderBy(({ m }) => m.date, "asc");
      },
    }),
  );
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
