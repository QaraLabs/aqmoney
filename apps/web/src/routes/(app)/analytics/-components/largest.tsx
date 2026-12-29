import { Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { RowMenu, TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { LargestTransaction } from "@aqmoney/core/lib/breakdown.ts";
import type { DateRange } from "@aqmoney/core/lib/compare.ts";
import type { PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { rangeDays } from "@aqmoney/core/lib/period.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Largest (DESIGN.md, Breakdown): the period's largest transactions on the side on show, each
// opening in Transactions, and a way to all of the period's. A plain list: the page scrolls it.

export function Largest({
  largest,
  transactionsById,
  count,
  unit,
  range,
  filters,
  ledger,
  className,
}: {
  largest: ReadonlyArray<LargestTransaction>;
  transactionsById: ReadonlyMap<string, Transaction>;
  /** All the period's transactions, both sides, as the link under the rows opens them. */
  count: number;
  unit: PeriodUnit;
  /** The period's dates, as `unitRange` gives them. */
  range: DateRange;
  /** The page's filters, which the links to Transactions carry. */
  filters: TransactionFilters;
  ledger: Ledger;
  className?: string;
}) {
  // the same rows on Transactions: the filters, and the period as its days
  const { first: from, last: to } = rangeDays(range);
  const search = { ...filters, from, to };
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{m.analytics_largest()}</CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        {largest.length === 0 ? (
          <p className="text-muted-foreground">{m.overview_nothing({ unit })}</p>
        ) : (
          <>
            <ul className="list-bleed flex flex-col">
              {largest.map((l) => {
                const t = transactionsById.get(l.id);
                return (
                  t && (
                    <li key={l.id}>
                      <RowMenu transaction={t} ledger={ledger}>
                        <TransactionRow
                          transaction={t}
                          ledger={ledger}
                          render={<Link to="/transactions" search={{ ...search, open: l.id }} />}
                        />
                      </RowMenu>
                    </li>
                  )
                );
              })}
            </ul>
            <Button
              variant="quiet"
              size="sm"
              className="my-2 -ml-3 self-start sm:-ml-3.5"
              render={<Link to="/transactions" search={search} />}
              nativeButton={false}
            >
              {m.overview_all_count({ count })}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
