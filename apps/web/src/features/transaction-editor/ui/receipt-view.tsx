import { numberLocale } from "@aqmoney/core/lib/intl.ts";
import { IoLink, IoOpen } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { CategoryChip, transactionParts } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { movementTone, shownAmount } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { sumMoney, toUnits } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import { ReceiptUnavailableError } from "@aqmoney/core/shared/api/zenmoney/receipts.ts";
import type { ReceiptItem } from "@aqmoney/core/shared/api/zenmoney/receipts.ts";
import { useReceiptDetails } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { receiptFrameUrl } from "@aqmoney/core/transaction-editor/receipt.ts";
import type { Receipt } from "@aqmoney/core/transaction-editor/receipt.ts";

// A receipt's items, as ZenMoney reads them through the app's server (shared/api/zenmoney/receipts.ts),
// and, for a receipt with a public page, that page as its fiscal operator shows it. The page is
// framed rather than read: the operators' APIs refuse requests from other sites, but most of
// their pages may be framed (`receiptFrameUrl`); the others are only a link. The frame is another site, so it learns nothing of this page beyond the receipt it shows.

const unavailableText: Record<ReceiptUnavailableError["reason"], () => string> = {
  "not-found": m.receipt_unavailable_not_found,
  failed: m.receipt_unavailable_failed,
};

/** An item's amount in the transaction's currency. */
export const itemUnits = (item: ReceiptItem) => toUnits(item.sum);

/**
 * The receipt's items, read once per code. With `selection`, each item has a checkbox; an item
 * already in a part shows that part's label and can be unticked when `onUnassign` is given.
 */
export function ReceiptItems({
  code,
  ledger,
  instrument,
  selection,
  className,
}: {
  code: string;
  ledger: Ledger;
  instrument: InstrumentId;
  selection?: {
    selected: ReadonlySet<number>;
    /** Item index to a short label (category name or part number) for items already assigned. */
    assigned?: ReadonlyMap<number, string>;
    onToggle: (index: number) => void;
    /** Unticking an assigned item removes it from its part; without this, assigned items are disabled. */
    onUnassign?: (index: number) => void;
    /** Prefix for checkbox ids so two lists of the same receipt do not collide in the DOM. */
    idPrefix?: string;
  };
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const details = useReceiptDetails(code);
  const currency = ledger.currencyOf(instrument);
  const quantity = new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: 3 });

  if (details.isPending) {
    return (
      <p role="status" className={cn("type-label text-muted-foreground", className)}>
        {m.receipt_items_loading()}
      </p>
    );
  }
  if (details.isError) {
    const reason =
      details.error instanceof ReceiptUnavailableError ? details.error.reason : "failed";
    return (
      <div className={cn("flex flex-wrap items-center gap-2", className)}>
        <p className="type-label text-muted-foreground">{unavailableText[reason]()}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => void details.refetch()}>
          {m.receipt_retry()}
        </Button>
      </div>
    );
  }

  return (
    <ul className={cn("flex flex-col", className)} aria-label={m.split_items()}>
      {details.data.items.map((item, index) => {
        const assignedLabel = selection?.assigned?.get(index);
        const isAssigned = assignedLabel !== undefined;
        const id = `${selection?.idPrefix ?? "receipt-item"}-${index}`;
        const label = (
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              className={cn("type-body", isAssigned ? "text-muted-foreground" : "text-foreground")}
            >
              {item.name}
            </span>
            {typeof item.quantity === "number" &&
              typeof item.price === "number" &&
              item.quantity !== 1 && (
                <span className="type-label text-muted-foreground">
                  {quantity.format(item.quantity)} ×{" "}
                  <Amount
                    value={{ units: toUnits(item.price), instrument }}
                    currency={currency}
                    tone="muted"
                    size="label"
                  />
                </span>
              )}
          </span>
        );
        return (
          <li key={index} className="flex items-center gap-3 py-2">
            {selection && (
              <Checkbox
                id={id}
                checked={isAssigned || selection.selected.has(index)}
                disabled={isAssigned && !selection.onUnassign}
                onCheckedChange={() =>
                  isAssigned ? selection.onUnassign?.(index) : selection.onToggle(index)
                }
              />
            )}
            {selection ? (
              <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                {label}
              </label>
            ) : (
              label
            )}
            {assignedLabel !== undefined && (
              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 type-label text-muted-foreground">
                {assignedLabel}
              </span>
            )}
            <Amount
              value={{ units: itemUnits(item), instrument }}
              currency={currency}
              tone={isAssigned ? "muted" : "plain"}
              size="body"
            />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Every live transaction linked to this receipt: shown when a receipt is split across two or more
 * transactions so each part shows the whole receipt total and links to its sibling parts.
 */
export function SharedReceiptTransactions({
  transactions,
  currentId,
  ledger,
}: {
  transactions: ReadonlyArray<Transaction>;
  currentId: string | undefined;
  ledger: Ledger;
}) {
  if (transactions.length < 2) {
    return null;
  }
  const parts = transactions.map((t) => {
    const info = transactionParts(t, ledger);
    return { t, info, amount: shownAmount(t, info.movement) };
  });
  const firstInstrument = parts[0]?.amount.instrument;
  const sameInstrument =
    firstInstrument !== undefined && parts.every((p) => p.amount.instrument === firstInstrument);
  const total = sameInstrument
    ? sumMoney(
        firstInstrument,
        parts.map((p) => p.amount),
      )
    : null;

  return (
    <div className="flex flex-col gap-1.5 border-y border-border py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 type-label text-muted-foreground">
          <IoLink aria-hidden className="size-3.5 shrink-0" />
          {m.receipt_shared_title({ count: transactions.length })}
        </span>
        {total && (
          <Amount
            value={total}
            currency={ledger.currencyOf(total.instrument)}
            tone="muted"
            size="label"
          />
        )}
      </div>
      <ul className="flex flex-col gap-0.5">
        {parts.map(({ t, info, amount }) => {
          const isCurrent = t.id === currentId;
          const content = (
            <>
              <CategoryChip
                size="sm"
                movement={info.movement}
                category={info.category}
                tagsById={ledger.tagsById}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate type-label text-foreground">{info.label}</span>
                {t.comment && (
                  <span className="truncate type-label font-normal text-muted-foreground">
                    {t.comment}
                  </span>
                )}
              </span>
              <Amount
                value={amount}
                currency={ledger.currencyOf(amount.instrument)}
                tone={movementTone[info.movement]}
                size="label"
              />
            </>
          );
          return (
            <li key={t.id}>
              {isCurrent ? (
                <div
                  aria-current="true"
                  className="flex items-center gap-2.5 rounded-xl bg-selected px-2 py-1.5"
                >
                  {content}
                </div>
              ) : (
                <Link
                  to="/transactions"
                  search={(prev) => ({ ...prev, open: t.id, copy: undefined })}
                  className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-accent"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The operator's page for a receipt with a link (only the link when the page cannot be framed), or
 * a note that it has none.
 */
export function ReceiptFrame({ receipt, className }: { receipt: Receipt; className?: string }) {
  if (!receipt.url) {
    return <p className="type-label text-muted-foreground">{m.receipt_no_page()}</p>;
  }
  const frameUrl = receiptFrameUrl(receipt);
  const link = (
    <a
      href={receipt.url}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "self-start")}
    >
      <IoOpen data-icon="inline-start" />
      {m.receipt_open_tab()}
    </a>
  );
  if (!frameUrl) {
    return link;
  }
  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <iframe
        src={frameUrl}
        title={m.receipt_frame_title()}
        referrerPolicy="no-referrer"
        // the operator's page is a script-driven app that loads the receipt from its own origin
        sandbox="allow-scripts allow-same-origin"
        className="min-h-80 w-full flex-1 rounded-2xl border border-border"
      />
      {link}
    </div>
  );
}

export function ReceiptDialog({
  receipt,
  open,
  onOpenChange,
}: {
  receipt: Receipt;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>{m.receipt_title()}</DialogTitle>
          <DialogDescription className="sr-only">{m.receipt_frame_title()}</DialogDescription>
        </DialogHeader>
        <ReceiptFrame receipt={receipt} className="flex-1" />
      </DialogContent>
    </Dialog>
  );
}
