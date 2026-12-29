import { useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import type { User } from "./schema.ts";
import { liveResult, useCollections, useReplica } from "./session.ts";

export type { User };

/** The signed-in user: main currency (`currency`), budget month start (`monthStartDay`). */
export function useUser() {
  const collections = useCollections();
  // The collection itself, not a query over it: a query result is ordered by key, while the collection keeps
  // ZenMoney's order, which puts the signed-in user first and family members, if any, after. The previous client
  // relied on this.
  const { data, isPending } = liveResult(useLiveQuery(() => collections?.user));
  return { data: data && (data[0] ?? null), isPending };
}

/**
 * Everyone who shares the account (docs/internals/shared-access.md): the signed-in user first, then the others. One
 * user for an account nobody shares.
 */
export function useUsers() {
  const collections = useCollections();
  return liveResult(useLiveQuery(() => collections?.user));
}

/** How a user is named next to what they entered: their email before the @ (ZenMoney's user has no name). */
export const userName = (user: Pick<User, "id" | "email">): string =>
  user.email?.split("@")[0] || String(user.id);

/** The day the user's months start on, 1 (a calendar month) until the user has loaded. */
export const useMonthStartDay = (): number => useUser().data?.monthStartDay ?? 1;

/**
 * Saves the whole edited user row with a new main currency or month start day. ZenMoney's API docs call the user
 * read-only, but its server takes these two fields on the signed-in user (observed by other clients, see #91) and
 * hands them to the user's other apps; nothing else of the row is edited here.
 */
export function useSaveUser() {
  const replica = useReplica();
  return useMutation({ mutationFn: (user: User) => replica().save({ user: [user] }) });
}
