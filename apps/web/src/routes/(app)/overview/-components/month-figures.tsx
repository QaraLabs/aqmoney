import { IoArrowForward } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import { StatAction, StatCard, StatDetail, StatLabel, StatValue } from "#/components/stat.tsx";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "#/components/ui/popover.tsx";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { negate } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { lowestAhead } from "@aqmoney/core/lib/period-end.ts";
import type { BalanceDay, PeriodEnd } from "@aqmoney/core/lib/period-end.ts";
import type { TypeValue } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { MonthSummary } from "@aqmoney/core/lib/month-summary.ts";
import { BalancePathChart } from "./balance-path-chart.tsx";

// The third figure of the month (DESIGN.md, Overview): where it leaves the money. The month running
// now has an end still ahead, so it reads the balance projected there; any other month, and a
// filtered one, reads its net. Both open what the figure is made of.

/** The balance at the month's end by what is planned, the arithmetic behind it, and what the month has kept so far. */
export function ProjectedCard({
  summary,
  end,
  days,
  today,
  date,
  currency,
  dated,
}: {
  summary: MonthSummary;
  end: PeriodEnd;
  /** The balance day by day to `date` (`balancePath`). */
  days: ReadonlyArray<BalanceDay>;
  today: string;
  /** The month's last day. */
  date: string;
  currency: CurrencyInfo;
  /** Says the day under the figure, where the cards beside it have a line there too. */
  dated: boolean;
}) {
  const locale = useSelector(localeAtom);
  // with the cards and accounts hidden, as the panel hides their balance
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("accounts"));
  const tone = end.free.units < 0 && !hidden ? "negative" : "plain";
  const lowest = lowestAhead(days, today);
  const parts: Array<[string, Money, TypeValue]> = [
    [m.period_end_income(), end.income, "income"],
    [m.period_end_expenses(), end.expenses, "expense"],
    [m.period_end_transfers(), end.transfers, "transfer"],
  ];
  return (
    <StatCard>
      <StatLabel>{m.period_end_title()}</StatLabel>
      <StatValue>
        <Amount value={end.free} currency={currency} tone={tone} hidden={hidden} size="headline" />
      </StatValue>
      {dated && <StatDetail>{m.period_end_by({ date: formatShortDate(date, locale) })}</StatDetail>}
      <Popover>
        <PopoverTrigger
          render={<StatAction opens="detail" aria-label={m.period_end_explain()} />}
        />
        <PopoverContent
          align="end"
          className="w-96 max-w-[calc(100vw-2rem)]"
          // the chart is the first stop, and focus on it opens its tooltip: only a keyboard asks
          initialFocus={(type) => type === "keyboard"}
        >
          <PopoverHeader>
            <PopoverTitle>{m.overview_adds_up()}</PopoverTitle>
          </PopoverHeader>
          {/* the line hides with the figures it is drawn from */}
          {!hidden && (
            <div className="flex flex-col gap-2">
              <BalancePathChart days={days} today={today} lowest={lowest} currency={currency} />
              {lowest && (
                <Sum>
                  <Line label={m.period_end_lowest({ date: formatShortDate(lowest.date, locale) })}>
                    <Amount
                      value={lowest.balance}
                      currency={currency}
                      tone={lowest.balance.units < 0 ? "negative" : "plain"}
                    />
                  </Line>
                </Sum>
              )}
            </div>
          )}
          <Sum>
            <Line label={m.period_end_now()}>
              <Amount value={end.now.money} currency={currency} hidden={hidden} />
            </Line>
            {parts.map(([label, value, type]) => (
              <Line
                key={type}
                label={
                  <Link
                    to="/schedule"
                    search={{ types: [type] }}
                    className="inline-flex items-center gap-1 underline decoration-muted-foreground underline-offset-4 hover:decoration-current"
                  >
                    {label}
                    <IoArrowForward aria-hidden className="size-3.5 shrink-0" />
                  </Link>
                }
              >
                <Amount value={value} currency={currency} signed={value.units !== 0} />
              </Line>
            ))}
            <Line total label={m.period_end_on({ date: formatShortDate(date, locale) })}>
              <Amount value={end.free} currency={currency} tone={tone} hidden={hidden} />
            </Line>
          </Sum>
          <Sum>
            <Line label={m.overview_result_so_far()}>
              <Amount
                value={summary.result.total}
                currency={currency}
                tone={summary.result.total.units < 0 ? "negative" : "plain"}
                signed
              />
            </Line>
          </Sum>
          <ResultParts result={summary.result} currency={currency} />
        </PopoverContent>
      </Popover>
    </StatCard>
  );
}

/** Income less expenses and what went to loans, and where the result sits. */
export function NetCard({
  summary,
  loans,
  currency,
}: {
  summary: MonthSummary;
  /** The ledger has had a loan, so the net counts payments on one. */
  loans: boolean;
  currency: CurrencyInfo;
}) {
  const { result } = summary;
  const repaid = summary.loans.total;
  const tone = result.total.units < 0 ? "negative" : "plain";
  return (
    <StatCard>
      <StatLabel>{m.overview_result()}</StatLabel>
      <StatValue>
        <Amount value={result.total} currency={currency} tone={tone} size="headline" signed />
      </StatValue>
      <Popover>
        <PopoverTrigger
          render={<StatAction opens="detail" aria-label={m.overview_result_explain()} />}
        />
        <PopoverContent align="end" className="w-88 max-w-[calc(100vw-2rem)]">
          <PopoverHeader>
            <PopoverTitle>{m.overview_adds_up()}</PopoverTitle>
          </PopoverHeader>
          <Sum>
            {/* A payment shrinks a debt rather than buying anything, but the money is gone all the
                same. A month that borrowed more than it repaid adds what it borrowed. */}
            {loans && (
              <Line label={repaid.units < 0 ? m.overview_borrowed() : m.overview_loans()}>
                <Amount value={negate(repaid)} currency={currency} signed={repaid.units !== 0} />
              </Line>
            )}
            <Line total label={m.overview_result()}>
              <Amount value={result.total} currency={currency} tone={tone} signed />
            </Line>
          </Sum>
          <ResultParts result={result} currency={currency} />
        </PopoverContent>
      </Popover>
    </StatCard>
  );
}

/** Where a month's net sits: moving money between a card and a deposit changes these two, never the net. */
function ResultParts({
  result,
  currency,
}: {
  result: MonthSummary["result"];
  currency: CurrencyInfo;
}) {
  // each of the two gives the other away, so hidden savings hide both
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("savings"));
  return (
    <dl className="flex flex-col gap-1 type-label font-normal text-muted-foreground">
      {(
        [
          [m.overview_result_savings(), result.inSavings],
          [m.overview_result_accounts(), result.onAccounts],
        ] as const
      ).map(([label, value]) => (
        <Line key={label} label={label}>
          <Amount
            value={value}
            currency={currency}
            tone="muted"
            size="label"
            signed
            hidden={hidden}
          />
        </Line>
      ))}
    </dl>
  );
}

/** A sum set out line by line, its total under a rule. */
function Sum(props: React.ComponentProps<"dl">) {
  return <dl className="flex flex-col gap-2.5 type-body" {...props} />;
}

function Line({
  label,
  total = false,
  children,
}: {
  label: React.ReactNode;
  total?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      data-total={total || undefined}
      className="flex items-baseline justify-between gap-4 data-total:border-t data-total:border-border data-total:pt-2.5 data-total:font-medium"
    >
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0">{children}</dd>
    </div>
  );
}
