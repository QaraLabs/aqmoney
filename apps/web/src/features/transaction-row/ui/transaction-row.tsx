import { CalendarXIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import {
  Row,
  RowContent,
  RowDescription,
  RowTitle,
  RowTrailing,
  type RowProps,
} from "#/components/row.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { counterAmount, movementTone, originalAmount, shownAmount } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { transactionParts } from "../lib/parts.ts";
import { CategoryChip } from "./category-chip.tsx";

// One transaction as a Row (DESIGN.md, Row): the category chip, the category or `A → B` for a
// transfer, the account and payee under it, and the amount in the colour of what happened.
// A cross-currency transfer shows both sides; a purchase in another currency shows what it cost there.
// Navigation is the caller's, through `render`. A deleted row (listed with `deleted=true`) is faded,
// its second line starts with "Deleted" and its amounts are struck through: it counts in no total.
// A planned operation has a dashed ring for its chip; a missed one has the day it was due under its amount. `dated` puts the day first in the second line.

interface TransactionRowProps extends Omit<RowProps, "children"> {
  transaction: Transaction;
  ledger: Ledger;
  /** A planned operation, still to come or missed (its day went by unrecorded). */
  planned?: "upcoming" | "missed" | undefined;
  /** The date opens the second line, where no day heading gives it. */
  dated?: boolean;
  /** Dots for every amount, where the row stands for a hidden group (Savings, What changed). */
  hideAmounts?: boolean;
  /** How many transactions share this row's receipt, when more than one. */
  receiptCount?: number;
}

export function TransactionRow({
  transaction: t,
  ledger,
  planned,
  dated = false,
  hideAmounts = false,
  receiptCount,
  ...props
}: TransactionRowProps) {
  const locale = useSelector(localeAtom);
  const { movement, category, label, account, payee } = transactionParts(t, ledger);

  let title: string;
  let detail: (string | null)[];
  switch (movement) {
    case "income":
    case "expense":
      title = label;
      detail = [account, payee];
      break;
    case "debt":
      title = payee ?? label;
      detail = [account];
      break;
    default:
      title = account;
      detail = [label];
  }
  if (t.comment) detail.push(t.comment);
  if (receiptCount !== undefined && receiptCount > 1) {
    detail.push(m.receipt_shared_badge({ count: receiptCount }));
  }
  // on a shared account, who entered it
  detail.push(ledger.enteredBy(t.user) ?? null);
  if (t.deleted) detail.unshift(m.tx_deleted());

  const description = detail.filter(Boolean).join(" · ");
  const amount = shownAmount(t, movement);
  const counter = counterAmount(t, movement);
  const paid = originalAmount(t, movement);

  return (
    <Row data-id={t.id} dimmed={t.deleted} {...props}>
      <CategoryChip
        movement={movement}
        category={category}
        tagsById={ledger.tagsById}
        planned={planned !== undefined}
        receipt={Boolean(t.qrCode)}
      />
      <RowContent>
        {/* both truncate in a narrow card; a pointer reads the rest on hover, a tap opens it all */}
        <RowTitle title={title}>{title}</RowTitle>
        <RowDescription title={description}>
          {dated && (
            <>
              {planned === "missed" ? (
                <span className="text-caution">
                  {m.tx_planned_missed()} {formatShortDate(t.date, locale)}
                </span>
              ) : (
                formatShortDate(t.date, locale)
              )}
              {description && " · "}
            </>
          )}
          {description}
        </RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount
          value={amount}
          currency={ledger.currencyOf(amount.instrument)}
          tone={movementTone[movement]}
          hidden={hideAmounts}
          struck={t.deleted}
        />
        {counter && (
          <span className="type-label font-normal text-muted-foreground">
            →{" "}
            <Amount
              value={counter}
              currency={ledger.currencyOf(counter.instrument)}
              tone="muted"
              size="label"
              hidden={hideAmounts}
              struck={t.deleted}
            />
          </span>
        )}
        {paid && (
          <Amount
            value={paid}
            currency={ledger.currencyOf(paid.instrument)}
            tone="muted"
            size="label"
            hidden={hideAmounts}
            struck={t.deleted}
          />
        )}
        {planned === "missed" && !dated ? (
          <span className="type-label inline-flex items-center gap-1 text-caution">
            <span className="sr-only">{m.tx_planned_missed()}</span>
            {formatShortDate(t.date, locale)}
            <CalendarXIcon aria-hidden className="size-4" />
          </span>
        ) : (
          planned !== undefined && <span className="sr-only">{m.tx_planned()}</span>
        )}
      </RowTrailing>
    </Row>
  );
}
