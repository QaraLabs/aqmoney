import { cn } from "cn";
import { ArrowDownLeftIcon, ArrowUpRightIcon, TrayIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { movementTone } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { negate } from "#/lib/money.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { shownTitle } from "#/shared/api/zenmoney/joined-accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsMovement } from "../-lib/savings.ts";

// Movements (DESIGN.md, Savings 4): every transfer into or out of the savings set, newest first.
// Each row names both accounts and both sides of a cross-currency transfer, `27 750 ₸ → 61.40
// USDT`, with the savings side's value in the display currency under it, and opens the
// transaction. A long list scrolls inside the card and renders only the rows in view.
// Where a contribution came from and what a withdrawal paid for are not recorded in ZenMoney, so
// they are not shown.

const ROW_HEIGHT = 56;

export function Movements({
  movements,
  filters,
  ledger,
  currency,
  hidden,
  beside,
}: {
  movements: readonly SavingsMovement[];
  /** The search a row opens the transaction list with (`savingsFilters`). */
  filters: TransactionFilters;
  ledger: Ledger;
  currency: number;
  hidden: boolean;
  /** In the default layout, beside the two other cards. */
  beside: boolean;
}) {
  const locale = useSelector(localeAtom);
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: movements.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
  });
  const display = ledger.currencyOf(currency);
  const title = (id: string | null) => shownTitle(id, ledger) ?? m.tx_unknown_account();

  return (
    // Beside What changed (xl), the card takes that card's height rather than setting the row's: its
    // own size is contained, and the list scrolls inside it.
    <Card className={cn("min-h-0", beside && "xl:contain-size")}>
      <CardHeader>
        <CardTitle>{m.savings_movements()}</CardTitle>
        <CardAction className="type-label font-normal text-muted-foreground">
          {m.savings_movements_count({ count: movements.length })}
        </CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        {movements.length === 0 ? (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TrayIcon />
              </EmptyMedia>
              <EmptyTitle>{m.savings_movements_empty()}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <div
            ref={scrollRef}
            className={cn(
              "list-bleed max-h-[35rem] min-h-0 flex-1 overflow-y-auto",
              beside && "xl:max-h-none",
            )}
          >
            <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((item) => {
                const mv = movements[item.index];
                if (!mv) return null;
                const into = mv.kind === "contribution";
                const from = into ? mv.otherAccount : mv.savingsAccount;
                const to = into ? mv.savingsAccount : mv.otherAccount;
                // the leg that left first, then the one that arrived
                const out = into ? mv.counter : mv.native;
                const arrived = into ? mv.native : mv.counter;
                const crossCurrency =
                  out !== null && arrived !== null && out.instrument !== arrived.instrument;
                return (
                  <Row
                    key={mv.id}
                    data-index={item.index}
                    className="absolute top-0 left-0"
                    style={{ transform: `translateY(${item.start}px)` }}
                    render={<Link to="/transactions" search={{ open: mv.id, ...filters }} />}
                  >
                    <IconChip tone={movementTone[into ? "to-savings" : "from-savings"]}>
                      {into ? <ArrowDownLeftIcon /> : <ArrowUpRightIcon />}
                    </IconChip>
                    <RowContent>
                      <RowTitle>
                        {title(from)} → {title(to)}
                      </RowTitle>
                      <RowDescription>
                        {formatShortDate(mv.date, locale)}
                        {crossCurrency && out && arrived && (
                          <>
                            {" · "}
                            <Amount
                              value={out}
                              currency={ledger.currencyOf(out.instrument)}
                              tone="muted"
                              size="label"
                              hidden={hidden}
                            />
                            {" → "}
                            <Amount
                              value={arrived}
                              currency={ledger.currencyOf(arrived.instrument)}
                              tone="muted"
                              size="label"
                              hidden={hidden}
                            />
                          </>
                        )}
                      </RowDescription>
                    </RowContent>
                    <RowTrailing>
                      <Amount
                        value={into ? mv.native : negate(mv.native)}
                        currency={ledger.currencyOf(mv.native.instrument)}
                        tone={movementTone[into ? "to-savings" : "from-savings"]}
                        signed
                        hidden={hidden}
                      />
                      {mv.native.instrument !== currency && (
                        <ValuedAmount
                          value={mv.value}
                          currency={display}
                          rates={{
                            rateDate: mv.rateDate,
                            currentRate: mv.rateSource === "current",
                          }}
                          tone="muted"
                          size="label"
                          hidden={hidden}
                        />
                      )}
                    </RowTrailing>
                  </Row>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
