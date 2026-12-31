import { useMemo, useState } from "react";
import { IoCheckmarkCircle, IoEllipseOutline } from "react-icons/io5";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

const PAGE = 30;

export function PurchasePicker({
  ledger,
  transactions,
  title,
  initial = [],
  onSave,
  onClose,
}: {
  ledger: Ledger;
  transactions: ReadonlyArray<Transaction>;
  title: string;
  initial?: ReadonlyArray<string>;
  onSave: (ids: Array<string>) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState(() => new Set(initial));
  const [onlyPicked, setOnlyPicked] = useState(false);
  const matches = useMemo(
    () =>
      transactions.filter(
        (t) =>
          (!onlyPicked || picked.has(t.id)) &&
          (t.date.includes(query.trim()) || matchesSearch(t, query, ledger)),
      ),
    [transactions, query, onlyPicked, picked, ledger],
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)_auto] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Input
          value={query}
          placeholder={m.lab_search()}
          aria-label={m.tx_search_label()}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
        />
        <div className="min-h-0 overflow-y-auto">
          {!matches.length && (
            <p className="type-body text-muted-foreground">{m.plan_link_empty()}</p>
          )}
          {matches.slice(0, limit).map((t) => {
            const selected = picked.has(t.id);
            const Icon = selected ? IoCheckmarkCircle : IoEllipseOutline;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={selected}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl text-left hover:bg-accent"
                onClick={() => {
                  const next = new Set(picked);
                  if (selected) {
                    next.delete(t.id);
                  } else {
                    next.add(t.id);
                  }
                  setPicked(next);
                }}
              >
                <span className="flex w-16 shrink-0 flex-col items-center gap-0.5 type-label text-muted-foreground">
                  <Icon aria-hidden className={selected ? "size-5 text-brand" : "size-5"} />
                  <time dateTime={t.date}>{formatShortDate(t.date, getLocale())}</time>
                </span>
                <TransactionRow transaction={t} ledger={ledger} className="flex-1" />
              </button>
            );
          })}
          {matches.length > limit && (
            <Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>
              {m.plan_link_more()}
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button
            variant={onlyPicked ? "secondary" : "ghost"}
            aria-pressed={onlyPicked}
            onClick={() => setOnlyPicked(!onlyPicked)}
          >
            {m.tx_selected_count({ count: picked.size })}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {m.cancel()}
          </Button>
          <Button
            onClick={() => {
              onSave([...picked]);
              onClose();
            }}
          >
            {m.editor_save()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
