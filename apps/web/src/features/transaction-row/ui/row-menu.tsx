import { Link } from "@tanstack/react-router";
import {
  ArrowCounterClockwiseIcon,
  CopyIcon,
  FunnelSimpleIcon,
  TrashIcon,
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
import { useDeleteWithUndo } from "#/hooks/use-delete-with-undo.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { filtersOf, onlyFilter } from "#/lib/transaction-filters.ts";
import { useRestoreTransaction, type Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// A transaction row's right-click menu, in every list of them: restore it when it is deleted,
// duplicate it, narrow Transactions to its payee, its category or one of its accounts, or delete
// it. Each filter replaces the filters and the search, keeps the period, and is a link, so it
// opens in a new tab too.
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
  const deleteWithUndo = useDeleteWithUndo();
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
        {!t.deleted && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onClick={() => deleteWithUndo([t])}>
              <TrashIcon />
              {m.editor_delete()}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
