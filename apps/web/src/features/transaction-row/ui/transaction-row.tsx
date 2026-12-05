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
import { counterAmount, movementTone, originalAmount, shownAmount } from "#/lib/ledger.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { transactionParts } from "../lib/parts.ts";
import { CategoryChip } from "./category-chip.tsx";

// One transaction as a Row (DESIGN.md, Row): the category chip, the category or `A → B` for a
// transfer, the account and payee under it, and the amount in the colour of what happened.
// A cross-currency transfer shows both sides; a purchase in another currency shows what it cost there.
// `description` replaces the second line, as Plans says there how often a plan repeats. Navigation is
// the caller's, through `render`. A deleted row (listed with `deleted=true`) is faded, its second line
// starts with "Deleted" and its amounts are struck through: it counts in no total.

interface TransactionRowProps extends Omit<RowProps, "children"> {
  transaction: Transaction;
  ledger: Ledger;
  description?: string;
}

export function TransactionRow({
  transaction: t,
  ledger,
  description: shownDescription,
  ...props
}: TransactionRowProps) {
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
  if (t.deleted) detail.unshift(m.tx_deleted());

  const description = shownDescription ?? detail.filter(Boolean).join(" · ");
  const amount = shownAmount(t, movement);
  const counter = counterAmount(t, movement);
  const paid = originalAmount(t, movement);

  return (
    <Row data-id={t.id} dimmed={t.deleted} {...props}>
      <CategoryChip movement={movement} category={category} tagsById={ledger.tagsById} />
      <RowContent>
        {/* both truncate in a narrow card; a pointer reads the rest on hover, a tap opens it all */}
        <RowTitle title={title}>{title}</RowTitle>
        <RowDescription title={description}>{description}</RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount
          value={amount}
          currency={ledger.currencyOf(amount.instrument)}
          tone={movementTone[movement]}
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
            struck={t.deleted}
          />
        )}
      </RowTrailing>
    </Row>
  );
}
