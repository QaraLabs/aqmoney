import {
  CheckIcon,
  DotsThreeVerticalIcon,
  LinkSimpleIcon,
  PencilSimpleIcon,
  SkipForwardIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { skipMarkerChanges } from "#/lib/schedule.ts";
import { useSavePlan, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// A planned operation in the agenda (DESIGN.md, Plans): the transaction it plans, drawn as planned
// (a dashed chip, its date in the caution colour once its day went by), a link to its series
// in the plan editor. Record opens the transaction editor on this occurrence, to check or change
// before it is saved. The menu names what it does to this occurrence and what to the whole series.
export function PlannedRow({
  marker,
  transaction,
  ledger,
  missed,
  selected,
  current,
  onFocus,
  onLink,
}: {
  marker: ReminderMarker;
  /** The marker as the transaction it plans. */
  transaction: Transaction;
  ledger: Ledger;
  missed: boolean;
  /** It is being recorded, or its series is open in the editor. */
  selected: boolean;
  /** The agenda's tab stop is on this row. */
  current: boolean;
  onFocus: () => void;
  onLink: (marker: ReminderMarker) => void;
}) {
  const save = useSavePlan();
  const tabIndex = current ? 0 : -1;
  const skip = () =>
    save.mutate(skipMarkerChanges(marker), {
      onSuccess: () => toast.add({ title: m.plan_skipped(), type: "success" }),
      onError: () =>
        toast.add({ title: m.editor_save_failed(), description: m.editor_undone(), type: "error" }),
    });

  return (
    <div className="flex items-center">
      <TransactionRow
        transaction={transaction}
        ledger={ledger}
        planned={missed ? "missed" : "upcoming"}
        selected={selected}
        className="min-w-0 flex-1"
        render={
          <Link
            from="/plan/"
            to="/plan"
            search={(prev) => ({ ...prev, plan: marker.reminder, record: undefined })}
            tabIndex={tabIndex}
            onFocus={onFocus}
          />
        }
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label={m.plan_record()}
              tabIndex={tabIndex}
              nativeButton={false}
              render={
                <Link
                  from="/plan/"
                  to="/plan"
                  search={(prev) => ({ ...prev, record: marker.id, plan: undefined })}
                />
              }
            />
          }
        >
          <CheckIcon />
        </TooltipTrigger>
        <TooltipContent>{m.plan_record()}</TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label={m.editor_more()}
              tabIndex={tabIndex}
            />
          }
        >
          <DotsThreeVerticalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => onLink(marker)}>
            <LinkSimpleIcon />
            {m.plan_link_title()}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={save.isPending} onClick={skip}>
            <SkipForwardIcon />
            {m.plan_skip()}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            render={
              <Link
                from="/plan/"
                to="/plan"
                search={(prev) => ({ ...prev, plan: marker.reminder, record: undefined })}
              />
            }
          >
            <PencilSimpleIcon />
            {m.plan_edit_series()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
