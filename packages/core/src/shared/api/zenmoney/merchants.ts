// Payees ZenMoney knows by id.
import { useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import { referrersOf, rewriteReferences } from "./references.ts";
import type { Referrers } from "./references.ts";
import { deletionRow } from "./replica.ts";
import type { DiffPayload, Merchant } from "./schema.ts";
import { liveResult, toRows, useCollections, useReplica } from "./session.ts";

export type { Merchant };

export function useMerchants() {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) => (collections ? q.from({ m: collections.merchant }) : undefined),
    }),
  );
}

export function useSaveMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Merchant | ReadonlyArray<Merchant>) =>
      replica().save({ merchant: toRows(rows) }),
  });
}

/**
 * Deletes a payee in one save: its transactions and planned operations are unlinked from it and keep its name as
 * their payee text, so they read as before. Refused as a whole, it is undone as a whole.
 */
export function useDeleteMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (merchant: Merchant) => {
      const r = replica();
      return r.save(planMerchantDeletion(merchant, referrersOf(r.collections)));
    },
  });
}

/** Merges `source` into `target` in one save (see `planMerchantMerge`). */
export function useMergeMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: ({ source, target }: { readonly source: Merchant; readonly target: Merchant }) => {
      const r = replica();
      return r.save(planMerchantMerge(source, target, referrersOf(r.collections)));
    },
  });
}

/** The save that deletes a payee (see `useDeleteMerchant`). */
export function planMerchantDeletion(merchant: Merchant, referrers: Referrers): DiffPayload {
  return {
    ...rewriteReferences(referrers, (row) =>
      row.merchant === merchant.id
        ? { merchant: null, payee: row.payee ?? merchant.title }
        : undefined,
    ),
    deletion: [deletionRow("merchant", merchant.id, merchant.user)],
  };
}

/**
 * The save that merges `source` into `target`: every transaction and planned operation linked to `source` links to
 * `target`, a payee text that was `source`'s name (or none) becomes `target`'s, any other text (a bank's own
 * wording) stays, and `source` is deleted.
 */
export function planMerchantMerge(
  source: Merchant,
  target: Merchant,
  referrers: Referrers,
): DiffPayload {
  if (source.id === target.id) {
    throw new Error(`Payee ${source.id} cannot be merged into itself`);
  }
  return {
    ...rewriteReferences(referrers, (row) =>
      row.merchant === source.id
        ? {
            merchant: target.id,
            payee: row.payee === null || row.payee === source.title ? target.title : row.payee,
          }
        : undefined,
    ),
    deletion: [deletionRow("merchant", source.id, source.user)],
  };
}

export function buildMerchant(
  input: { readonly title: string },
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Merchant {
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    title: input.title.trim(),
    mcc: null,
  };
}
