import { Link } from "@tanstack/react-router";
import { ArrowCounterClockwiseIcon, CopyIcon, FunnelSimpleIcon } from "@phosphor-icons/react";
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
import { filtersOf, onlyFilter } from "#/lib/transaction-filters.ts";
import { useRestoreTransaction, type Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// A row's right-click menu: restore it when it is deleted, duplicate it, or narrow the list to its
// payee, its category or one of its accounts. Each filter replaces the filters and the search,
// keeps the period, and is a link, so it opens in a new tab too.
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
            <Link
              to="/transactions"
              search={(prev) => ({
                ...prev,
                open: "new",
                copy: t.id,
                record: undefined,
                plan: undefined,
              })}
            />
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
                    ...onlyFilter(filter),
                    open: undefined,
                    copy: undefined,
                  })}
                />
              }
            >
              <FunnelSimpleIcon />
              {filter.label}
            </ContextMenuItem>
          ))}
        </ContextMenuGroup>
      </ContextMenuContent>
    </ContextMenu>
  );
}
