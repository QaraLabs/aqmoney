import { Amount } from "#/components/money/amount.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// What the period came to (DESIGN.md, Breakdown), first on a phone: income against expenses as two bars of
// one scale. A wider screen has it in Cash flow.

export function NetCard({
  income,
  expense,
  ledger,
}: {
  income: Money;
  expense: Money;
  ledger: Ledger;
}) {
  const currency = ledger.currencyOf(income.instrument);
  const scale = Math.max(1, income.units, expense.units);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.plan_year_net()}</CardTitle>
        <CardAction>
          <Amount
            value={subtractMoney(income, expense)}
            currency={currency}
            size="title"
            signed
            tone={income.units < expense.units ? "negative" : "income"}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {[
          { label: m.overview_income(), value: income, fill: "bg-income" },
          { label: m.overview_expenses(), value: expense, fill: "bg-foreground" },
        ].map(({ label, value, fill }) => (
          <div key={label} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground">{label}</span>
              <Amount value={value} currency={currency} />
            </div>
            <div aria-hidden className="h-2 rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${fill}`}
                // the runtime value: how much of the longer side it is
                style={{ width: `${(Math.max(0, value.units) / scale) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
