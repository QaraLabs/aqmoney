import { Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { RowMenu, TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { LargestTransaction } from "#/lib/breakdown.ts";
import type { DateRange } from "#/lib/compare.ts";
import type { PeriodUnit } from "#/lib/month.ts";
import { rangeDays } from "#/lib/period.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// Largest (DESIGN.md, Breakdown): the period's largest transactions on the side on show, each
// opening in Transactions. Beside another card it is as tall as that card and scrolls inside it:
// it sets no height of its own, as the grid row stretches it. Alone in its row it is seven rows
// that scroll. On a phone an inner scroller would fight the page's, so it
// shows the first six and a way to the month's transactions.

export function Largest({
  largest,
  transactionsById,
  count,
  monthCount,
  unit,
  range,
  filters,
  ledger,
  className,
}: {
  largest: readonly LargestTransaction[];
  transactionsById: ReadonlyMap<string, Transaction>;
  /** The period's transactions on this side. */
  count: number;
  /** All the period's transactions, as the link under the phone's rows opens them. */
  monthCount: number;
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
        <CardAction className="type-label font-normal text-muted-foreground">
          {m.savings_transactions_count({ count })}
        </CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        {largest.length === 0 ? (
          <p className="text-muted-foreground">{m.overview_nothing({ unit })}</p>
        ) : (
          <>
            {/* Its height comes from the card beside it or from seven rows, never from its rows:
                `contain-size` keeps them out of the grid row's height. */}
            <ScrollArea className="list-bleed [--fade-end:0px] [--fade-start:0px] data-overflow-y-end:[--fade-end:--spacing(6)] data-overflow-y-start:[--fade-start:--spacing(6)] sm:h-[calc(var(--spacing-row)*7)] sm:[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)] @[56rem]:h-auto @[56rem]:min-h-[calc(var(--spacing-row)*4)] @[56rem]:flex-1 @[56rem]:contain-size">
              <ul className="flex flex-col max-sm:[&>li:nth-child(n+7)]:hidden">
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
            </ScrollArea>
            <Button
              variant="quiet"
              size="sm"
              className="mx-1 my-2 self-start sm:hidden"
              render={<Link to="/transactions" search={search} />}
              nativeButton={false}
            >
              {m.overview_all_count({ count: monthCount })}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
