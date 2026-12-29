import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { SheetDescription, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDate } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import { savingsSeries, savingsWaterfall } from "../-lib/savings.ts";
import type { SavingsAccountRow, SavingsInput } from "../-lib/savings.ts";
import { GrowthChart } from "./growth-chart.tsx";
import type { GrowthSeries } from "./growth-chart.tsx";
import { bucketLabel } from "./what-changed.tsx";

// What a row of Accounts opens (DESIGN.md, Net worth 5): the account's balance, what it is worth in
// the display currency when that is another one, its history over the period, and what changed it.
// The parts are counted as What changed counts them, for a savings set of this account alone, so
// here money moved in from another savings account is put in too, and they add up to the change.

const VALUE_LINE: ReadonlySet<GrowthSeries> = new Set<GrowthSeries>(["value"]);

export function AccountSheetBody({
  row,
  input,
  ledger,
  currency,
  hidden,
}: {
  row: SavingsAccountRow;
  input: SavingsInput;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const { account } = row;
  const { series, parts } = useMemo(() => {
    const own = { ...input, savingsIds: new Set([account.id]) };
    return {
      series: savingsSeries(own),
      parts: savingsWaterfall(own).buckets.filter((b) => b.value.units !== 0),
    };
  }, [input, account.id]);
  const converted = row.native.instrument !== row.value.instrument;
  return (
    <>
      <SheetHeader className="pr-14">
        <div className="flex min-w-0 items-center gap-3">
          <AccountGlyph account={account} savings />
          <div className="flex min-w-0 flex-col">
            <SheetTitle className="truncate">{account.title}</SheetTitle>
            {account.archive && (
              <SheetDescription className="type-label font-normal">
                {m.accounts_archived()}
              </SheetDescription>
            )}
          </div>
        </div>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
        <div className="flex flex-col gap-1">
          <Amount
            value={row.native}
            currency={ledger.currencyOf(row.native.instrument)}
            size="display"
            hidden={hidden}
          />
          {converted && (
            <p className="type-label font-normal text-muted-foreground">
              <Amount
                value={row.value}
                currency={currency}
                tone="muted"
                size="label"
                hidden={hidden}
              />
              {row.rates.rateDate !== null && (
                <>
                  {" · "}
                  {row.rates.currentRate
                    ? m.savings_rates_current({ date: formatDate(row.rates.rateDate, locale) })
                    : m.savings_rates_of({ date: formatDate(row.rates.rateDate, locale) })}
                </>
              )}
            </p>
          )}
        </div>
        <GrowthChart
          series={series}
          view="total"
          parts={[]}
          shown={VALUE_LINE}
          showArchived
          currency={currency}
          hidden={hidden}
          account={account.title}
        />
        <dl className="flex flex-col gap-2.5 type-body">
          {parts.map((part) => (
            <Fact key={part.kind} label={bucketLabel(part.kind)}>
              <Change value={part.value} currency={currency} hidden={hidden} />
            </Fact>
          ))}
          <div className="flex items-baseline justify-between gap-4 font-medium not-first:border-t not-first:border-border not-first:pt-2.5">
            <dt>{m.savings_account_change()}</dt>
            <dd>
              <Change value={row.change} currency={currency} hidden={hidden} />
            </dd>
          </div>
        </dl>
        {!hidden && (row.share !== null || Boolean(account.percent)) && (
          <dl className="flex flex-col gap-2.5 type-body">
            {row.share !== null && (
              <Fact label={m.savings_account_share()}>{formatPercent(row.share, locale)}</Fact>
            )}
            {account.percent ? (
              <Fact label={m.savings_account_rate()}>
                {formatPercent(account.percent / 100, locale)}
              </Fact>
            ) : null}
          </dl>
        )}
        <Button
          variant="secondary"
          render={<Link to="/transactions" search={{ accounts: [account.id] }} />}
          nativeButton={false}
        >
          {m.savings_account_transactions()}
        </Button>
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

function Change({
  value,
  currency,
  hidden,
}: {
  value: Money;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  return <Amount value={value} currency={currency} signed={value.units !== 0} hidden={hidden} />;
}
