import { Link } from "@tanstack/react-router";
import {
  ArrowCounterClockwiseIcon,
  CopyIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { filterLabel, filtersOf, quoteValue } from "#/lib/transaction-query.ts";
import { useRestoreTransaction, type Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// A row's right-click menu: restore it when it is deleted, duplicate it, or turn the list into a search for its payee, its
// category or one of its accounts. Each filter replaces the search, keeps the period, and is a
// link like the search itself, so it opens in a new tab too.
export function RowMenu({
  transaction: t,
  ledger,
  children,
}: {
  transaction: Transaction;
  ledger: Ledger;
  children: ReactNode;
}) {
  const restore = useRestoreTransaction();
  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {t.deleted && (
          <ContextMenuItem
            onClick={() =>
              restore.mutateAsync(t).catch(() =>
                toast.add({
                  title: m.tx_restore_failed(),
                  description: m.editor_undone(),
                  type: "error",
                }),
              )
            }
          >
            <ArrowCounterClockwiseIcon />
            {m.tx_restore()}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          render={
            <Link to="/transactions" search={(prev) => ({ ...prev, open: "new", copy: t.id })} />
          }
        >
          <CopyIcon />
          {m.editor_duplicate()}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuGroup>
          {filtersOf(t, ledger).map((filter) => (
            <ContextMenuItem
              key={`${filter.key}:${filter.value}`}
              render={
                <Link
                  to="/transactions"
                  search={(prev) => ({
                    ...prev,
                    q: `${filter.key}:${quoteValue(filter.value)}`,
                    open: undefined,
                    copy: undefined,
                  })}
                />
              }
            >
              {filter.key === "payee" ? <MagnifyingGlassIcon /> : <FunnelSimpleIcon />}
              {filterLabel(filter)}
            </ContextMenuItem>
          ))}
        </ContextMenuGroup>
      </ContextMenuContent>
    </ContextMenu>
  );
}
