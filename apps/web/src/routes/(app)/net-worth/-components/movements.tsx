import { IoArrowDown, IoArrowUp, IoChevronForward, IoFileTray } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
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

// Movements (DESIGN.md, Net worth 4): every transfer into or out of the savings set, newest first.
// Each row names both accounts and both sides of a cross-currency transfer, `27 750 ₸ → 61.40
// USDT`, with the savings side's value in the display currency under it, and opens the
// transaction. The latest few stand here; the count opens all of them in Transactions.
// Where a contribution came from and what a withdrawal paid for are not recorded in ZenMoney, so
// they are not shown.

/** The least it shows, however few accounts it stands beside. */
const MIN_SHOWN = 4;

export function Movements({
  movements,
  filters,
  days,
  beside,
  ledger,
  currency,
  hidden,
}: {
  movements: ReadonlyArray<SavingsMovement>;
  /** The search a row opens the transaction list with (`savingsFilters`). */
  filters: TransactionFilters;
  /** The first and last day of the period. */
  days: { from: string; to: string };
  /** How many accounts are listed beside it: it shows as many rows, so the two end together. */
  beside: number;
  ledger: Ledger;
  currency: number;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const display = ledger.currencyOf(currency);
  const title = (id: string | null) => shownTitle(id, ledger) ?? m.tx_unknown_account();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.savings_movements()}</CardTitle>
        {movements.length > 0 && (
          <CardAction>
            <Button
              variant="quiet"
              size="xs"
              className="-mr-2"
              render={<Link to="/transactions" search={{ ...filters, ...days }} />}
              nativeButton={false}
            >
              {m.savings_movements_count({ count: movements.length })}
              <IoChevronForward data-icon="inline-end" />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {movements.length === 0 ? (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoFileTray />
              </EmptyMedia>
              <EmptyTitle>{m.savings_movements_empty()}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="list-bleed">
            {movements.slice(0, Math.max(MIN_SHOWN, beside)).map((mv) => {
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
                  render={<Link to="/transactions" search={{ open: mv.id, ...filters }} />}
                >
                  <IconChip tone={movementTone[into ? "to-savings" : "from-savings"]}>
                    {into ? <IoArrowDown /> : <IoArrowUp />}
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
        )}
      </CardContent>
    </Card>
  );
}
