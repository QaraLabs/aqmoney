import {
  IoCheckmark,
  IoEllipsisVertical,
  IoLink,
  IoPencil,
  IoPlaySkipForward,
  IoRepeat,
} from "react-icons/io5";
import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useSkipOccurrence } from "./plan-editor.tsx";

// A planned operation in the agenda (DESIGN.md, Schedule): the transaction it plans, drawn as planned
// (a dashed chip, its date in the caution colour once its day went by). Clicking a recurring
// occurrence opens it to change its own date or details or skip just this time; a one-off opens
// its plan directly. Record opens the transaction editor on this occurrence, to check or change
// before it is saved. The menu names what it does to this occurrence and what to the whole series.
export function PlannedRow({
  marker,
  transaction,
  ledger,
  missed,
  series,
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
  /** Whether this occurrence belongs to a repeating series. */
  series: boolean;
  /** It is being recorded, edited, or its series is open in the editor. */
  selected: boolean;
  /** The agenda's tab stop is on this row. */
  current: boolean;
  onFocus: () => void;
  onLink: (marker: ReminderMarker) => void;
}) {
  const { skip, isPending } = useSkipOccurrence();
  const tabIndex = current ? 0 : -1;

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
            from="/schedule/"
            to="/schedule"
            search={(prev) =>
              series
                ? { ...prev, occurrence: marker.id, plan: undefined, record: undefined }
                : { ...prev, plan: marker.reminder, occurrence: undefined, record: undefined }
            }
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
                  from="/schedule/"
                  to="/schedule"
                  search={(prev) => ({
                    ...prev,
                    record: marker.id,
                    plan: undefined,
                    occurrence: undefined,
                  })}
                />
              }
            />
          }
        >
          <IoCheckmark />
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
          <IoEllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem
            render={
              <Link
                from="/schedule/"
                to="/schedule"
                search={(prev) =>
                  series
                    ? { ...prev, occurrence: marker.id, plan: undefined, record: undefined }
                    : { ...prev, plan: marker.reminder, occurrence: undefined, record: undefined }
                }
              />
            }
          >
            <IoPencil />
            {series ? m.plan_edit_occurrence() : m.plan_edit_title()}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onLink(marker)}>
            <IoLink />
            {m.plan_link_title()}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isPending} onClick={() => skip(marker)}>
            <IoPlaySkipForward />
            {m.plan_skip()}
          </DropdownMenuItem>
          {series && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                render={
                  <Link
                    from="/schedule/"
                    to="/schedule"
                    search={(prev) => ({
                      ...prev,
                      plan: marker.reminder,
                      occurrence: undefined,
                      record: undefined,
                    })}
                  />
                }
              >
                <IoRepeat />
                {m.plan_edit_series()}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
