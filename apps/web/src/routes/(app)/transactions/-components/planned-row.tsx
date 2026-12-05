import { CheckIcon, SkipForwardIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useId } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useSavePlan, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { DiffPayload } from "#/shared/api/zenmoney/schema.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { processMarkerChanges, skipMarkerChanges } from "../-lib/schedule.ts";

// A planned operation in the list (DESIGN.md, Planned operations): the transaction it plans, a
// link to its plan in the plan editor, then whether it is missed or still to come and two quiet
// actions, Record and Skip this time. The actions take a column of their own beside the row, as
// buttons cannot sit inside its link.
export function PlannedRow({
  marker,
  transaction,
  ledger,
  today,
  current,
  onFocus,
}: {
  marker: ReminderMarker;
  /** The marker as the transaction it plans. */
  transaction: Transaction;
  ledger: Ledger;
  today: string;
  /** The list's tab stop is on this row. */
  current: boolean;
  onFocus: () => void;
}) {
  const save = useSavePlan();
  const badge = useId();
  const missed = marker.date < today;
  const tabIndex = current ? 0 : -1;
  const apply = (changes: DiffPayload, done: string) =>
    save.mutate(changes, {
      onSuccess: () => toast.add({ title: done, type: "success" }),
      onError: () =>
        toast.add({ title: m.editor_save_failed(), description: m.editor_undone(), type: "error" }),
    });

  return (
    <div className="flex items-center gap-1">
      <TransactionRow
        transaction={transaction}
        ledger={ledger}
        aria-describedby={badge}
        className="min-w-0 flex-1"
        render={
          <Link
            to="/transactions"
            search={(prev) => ({ ...prev, plan: marker.reminder })}
            tabIndex={tabIndex}
            onFocus={onFocus}
          />
        }
      />
      <Badge id={badge} variant={missed ? "negative" : "secondary"}>
        {missed ? m.tx_planned_missed() : m.tx_planned()}
      </Badge>
      <PlannedAction
        label={m.plan_record()}
        tabIndex={tabIndex}
        disabled={save.isPending}
        onClick={() => apply(processMarkerChanges(marker, today), m.plan_recorded())}
      >
        <CheckIcon />
      </PlannedAction>
      <PlannedAction
        label={m.plan_skip()}
        tabIndex={tabIndex}
        disabled={save.isPending}
        onClick={() => apply(skipMarkerChanges(marker), m.plan_skipped())}
      >
        <SkipForwardIcon />
      </PlannedAction>
    </div>
  );
}

function PlannedAction({
  label,
  children,
  ...props
}: { label: string } & Omit<React.ComponentProps<typeof Button>, "aria-label">) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="quiet" size="icon-sm" aria-label={label} {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
