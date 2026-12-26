import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { currencyFormat } from "#/lib/device-preferences.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { SafeToSpend } from "#/lib/safe-to-spend.ts";
import { formatMoney, type CurrencyInfo, type Money } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

// What can still be spent this month, and the three figures it comes from, on one bar: the whole bar
// is the month's income.
export function SafeCard({
  figures,
  until,
  currency,
}: {
  figures: SafeToSpend;
  until: string;
  currency: CurrencyInfo;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const { income, spent, planned, safe, perDay } = figures;
  const whole = Math.max(1, income.units, spent.units + planned.units);
  const parts: { label: string; value: Money; fill: string }[] = [
    { label: m.plan_budget_spent(), value: spent, fill: "bg-foreground" },
    { label: m.plan_still_in_plans(), value: planned, fill: "bg-transfer" },
  ];
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div>
            <p className="flex items-center gap-2 text-muted-foreground">
              {safe.units >= 0 && <span className="size-2 rounded-[2px] bg-income" />}
              {safe.units < 0
                ? m.plan_safe_short({ date: until })
                : m.plan_safe_until({ date: until })}
            </p>
            <Amount
              value={safe}
              currency={currency}
              size="display"
              tone={safe.units < 0 ? "negative" : "plain"}
            />
          </div>
          {perDay && (
            <p className="text-muted-foreground">
              {m.plan_safe_per_day({ amount: formatMoney(perDay, currency, locale, { format }) })}
            </p>
          )}
        </div>
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {parts.map(({ label, value, fill }) => (
            <span
              key={label}
              className={fill}
              style={{ flexBasis: `${(value.units / whole) * 100}%` }}
            />
          ))}
          {safe.units > 0 && <span className="flex-1 bg-income" />}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 sm:gap-x-12">
          <div>
            <dt className="type-label text-muted-foreground">{m.overview_income()}</dt>
            <dd>
              <Amount value={income} currency={currency} size="title" />
            </dd>
          </div>
          {parts.map(({ label, value, fill }) => (
            <div key={label}>
              <dt className="flex items-center gap-2 type-label text-muted-foreground">
                <span className={cn("size-2 rounded-[2px]", fill)} />
                {label}
              </dt>
              <dd>
                <Amount value={value} currency={currency} size="title" />
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
