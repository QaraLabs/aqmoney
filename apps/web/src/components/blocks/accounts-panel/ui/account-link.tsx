import { Link, useMatchRoute, useNavigate } from "@tanstack/react-router";

import { selectAccount, toggleAccount } from "@aqmoney/core/lib/transaction-filters.ts";

/** Account-wide screens do not filter by an account, so a row there opens its transactions. */
function useUnfilteredPage(): boolean {
  const matchRoute = useMatchRoute();
  return Boolean(
    matchRoute({ to: "/net-worth" }) ||
    matchRoute({ to: "/events" }) ||
    matchRoute({ to: "/audit" }) ||
    matchRoute({ to: "/subscriptions" }) ||
    matchRoute({ to: "/settings", fuzzy: true }),
  );
}

/**
 * The link of an account in the panel and its strip. A press filters the screen by that account
 * alone; with Shift it adds the account to the ones selected, or takes it out.
 */
export function AccountLink({
  ids,
  history = false,
  onSelect,
  onClick,
  ...props
}: Omit<React.ComponentProps<"a">, "href"> & {
  /** The account's own id, or every id of a group. */
  ids: ReadonlyArray<string>;
  /** Opens Transactions over all time instead of filtering the screen. */
  history?: boolean;
  onSelect?: () => void;
}) {
  const navigate = useNavigate();
  const unfiltered = useUnfilteredPage();
  const press = (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    onSelect?.();
    if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    // the browser would open the link in a new window
    event.preventDefault();
    if (unfiltered) {
      void navigate({
        to: "/transactions",
        search: ({ accounts }) => toggleAccount({ accounts }, ids),
      });
    } else {
      void navigate({ to: ".", search: (prev) => toggleAccount(prev, ids) });
    }
  };
  return unfiltered || history ? (
    <Link {...props} to="/transactions" search={{ accounts: [...ids] }} onClick={press} />
  ) : (
    <Link {...props} to="." search={(prev) => selectAccount(prev, ids)} onClick={press} />
  );
}
