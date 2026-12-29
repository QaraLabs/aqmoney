import { useMemo, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "#/components/ui/command.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { transactionKind } from "@aqmoney/core/lib/money.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import {
  canLinkToPlan,
  useLinkPlanTransaction,
} from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

const PAGE_SIZE = 30;

export function LinkPlanDialog({
  marker,
  ledger,
  onClose,
}: {
  marker: ReminderMarker;
  ledger: Ledger;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<string>();
  const { data } = useTransactions();
  const link = useLinkPlanTransaction();
  const kind = transactionKind(marker, ledger.accountsById);
  const matches = useMemo(
    () =>
      data?.filter(
        (t) =>
          canLinkToPlan(t) &&
          transactionKind(t, ledger.accountsById) === kind &&
          matchesSearch(t, query, ledger),
      ),
    [data, kind, ledger, query],
  );
  const shown = matches?.slice(0, limit);
  const chosen = shown?.find((t) => t.id === selected);
  const locale = getLocale();

  return (
    <Dialog open onOpenChange={(open) => !open && !link.isPending && onClose()}>
      <DialogContent
        className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 sm:max-w-xl"
        initialFocus={input}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{m.plan_link_title()}</DialogTitle>
          <DialogDescription>
            {m.plan_link_description({ date: formatDate(marker.date, locale) })}
          </DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} label={m.tx_search_label()}>
          <CommandInput
            ref={input}
            value={query}
            onValueChange={(value) => {
              setQuery(value);
              setSelected(undefined);
              setLimit(PAGE_SIZE);
            }}
            aria-label={m.tx_search_label()}
            placeholder={m.tx_search_placeholder()}
            disabled={link.isPending}
          />
          <CommandList>
            {data === undefined ? (
              <CommandEmpty>{m.status_loading()}</CommandEmpty>
            ) : (
              <CommandEmpty>{m.plan_link_empty()}</CommandEmpty>
            )}
            {shown?.map((transaction) => (
              <CommandItem
                key={transaction.id}
                value={transaction.id}
                onSelect={setSelected}
                disabled={link.isPending}
                data-checked={transaction.id === selected || undefined}
              >
                <time
                  dateTime={transaction.date}
                  className="max-w-16 shrink-0 type-label text-muted-foreground"
                >
                  {formatShortDate(transaction.date, locale)}
                </time>
                <TransactionRow transaction={transaction} ledger={ledger} density="compact" />
              </CommandItem>
            ))}
            {matches && matches.length > limit && (
              <CommandItem
                value="more"
                onSelect={() => setLimit(limit + PAGE_SIZE)}
                disabled={link.isPending}
              >
                {m.plan_link_more()}
              </CommandItem>
            )}
          </CommandList>
        </Command>
        <DialogFooter>
          <Button variant="ghost" disabled={link.isPending} onClick={onClose}>
            {m.cancel()}
          </Button>
          <Button
            disabled={!chosen || link.isPending}
            onClick={() => {
              if (!chosen) {
                return;
              }
              link.mutate(
                { markerId: marker.id, transactionId: chosen.id },
                {
                  onSuccess: () => {
                    toast.add({ title: m.plan_link_done(), type: "success" });
                    onClose();
                  },
                  onError: () => toast.add({ title: m.plan_link_failed(), type: "error" }),
                },
              );
            }}
          >
            {m.plan_link_action()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
