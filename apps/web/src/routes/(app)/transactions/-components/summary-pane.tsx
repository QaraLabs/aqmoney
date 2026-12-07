import { XIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { EditorSheet } from "#/components/editor-sheet.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "#/lib/category.ts";
import { formatDate } from "#/lib/format-date.ts";
import { flowsOf, isUndated, type LedgerContext } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { isoDate } from "#/lib/month.ts";
import { subtractMoney, type ConvertedTotal } from "#/lib/money.ts";
import type { RateNote } from "#/lib/rates.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { expensesByCategory } from "../-lib/summary.ts";

const route = getRouteApi("/(app)/transactions/");

// What the listed transactions add up to (DESIGN.md, Transactions), in the pane the editor uses
// when no transaction is open: how many and over which days, income minus expenses, the four
// flows apart (a transfer or a debt is never income or an expense), and where the expenses went
// by category. It sums exactly the rows the list shows, search and filters included, so it
// answers "what is this list". Totals are at ZenMoney's current rates, as the rows read, and each
// names its rate date on hover. Opened by Summary beside New; `summary` in the URL.
export function SummaryPane({
  transactions,
  ledger,
  context,
}: {
  transactions: readonly Transaction[];
  ledger: Ledger;
  context: LedgerContext;
}) {
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  const close = () => void navigate({ search: (prev) => ({ ...prev, summary: undefined }) });
  const content = (
    <Summary transactions={transactions} ledger={ledger} context={context} onClose={close} />
  );
  if (wide) return <Card className="w-pane shrink-0 gap-0 py-0">{content}</Card>;
  return (
    <EditorSheet onClose={close} aria-label={m.tx_summary()}>
      {content}
    </EditorSheet>
  );
}

function Summary({
  transactions,
  ledger,
  context,
  onClose,
}: {
  transactions: readonly Transaction[];
  ledger: Ledger;
  context: LedgerContext;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  // Esc closes it, as it closes the editor in the same pane
  useHotkey(shortcuts.close, onClose);
  const main = ledger.currencyOf(ledger.currency);
  const flows = useMemo(() => flowsOf(transactions, context), [transactions, context]);
  const categories = useMemo(
    () => expensesByCategory(transactions, { ...context, tagsById: ledger.tagsById }),
    [transactions, context, ledger],
  );
  const net = subtractMoney(flows.income.money, flows.expenses.money);
  // Newest first, so the last is the oldest. Opening amounts have no day (`isUndated`): they are
  // listed last, and neither the days nor the sums below count them.
  const dated = transactions.filter((t) => !isUndated(t));
  const newest = dated[0]?.date;
  const oldest = dated.at(-1)?.date;
  // every category, so the list names where all of it went (the pane scrolls)
  const lines = categories.map((c) => ({
    key: c.tag?.id ?? "",
    label: c.tag?.title ?? m.tx_no_category(),
    color: c.tag ? categoryColor(c.tag, ledger.tagsById) : "var(--on-surface-faint)",
    total: c.total,
  }));
  const expenses = flows.expenses.money.units;

  return (
    <section aria-labelledby="summary-title" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 px-6 pt-5 pb-3 max-sm:px-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id="summary-title" className="truncate type-title">
            {m.tx_summary_count({ count: transactions.length })}
          </h2>
          {newest && oldest && (
            <p className="truncate type-label font-normal text-muted-foreground">
              {oldest === newest
                ? formatDate(newest, locale)
                : `${formatDate(oldest, locale)} – ${formatDate(newest, locale)}`}
            </p>
          )}
        </div>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="quiet" size="icon-sm" aria-label={m.close()} onClick={onClose} />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipContent>{m.close()}</TooltipContent>
        </Tooltip>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6 max-sm:px-4">
        <div className="flex flex-col gap-1">
          <span className="type-label font-normal text-muted-foreground">{m.tx_summary_net()}</span>
          <ValuedAmount
            value={net}
            currency={main}
            tone={net.units < 0 ? "negative" : "plain"}
            signed
            size="headline"
            rates={noteOf(flows.income, flows.expenses)}
          />
        </div>
        <dl className="flex flex-col gap-2 type-body">
          {(
            [
              [m.tx_total_income(), flows.income, "income"],
              [m.tx_total_expenses(), flows.expenses, "plain"],
              [m.tx_total_transfers(), flows.transfers, "transfer"],
              [m.tx_total_debts(), flows.debts, "transfer"],
            ] as const
          ).map(([label, total, tone]) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                <ValuedAmount
                  value={total.money}
                  currency={main}
                  tone={tone}
                  rates={noteOf(total)}
                />
              </dd>
            </div>
          ))}
        </dl>
        {lines.length > 0 && expenses > 0 && (
          <section aria-labelledby="summary-categories" className="flex flex-col gap-3">
            <h3 id="summary-categories" className="type-label text-muted-foreground">
              {m.tx_summary_by_category()}
            </h3>
            {/* the shares as one bar; the list under it gives every figure */}
            <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
              {lines.map((line) => (
                <div
                  key={line.key}
                  className="h-full min-w-0.5"
                  style={{
                    width: `${(line.total.money.units / expenses) * 100}%`,
                    background: line.color,
                  }}
                />
              ))}
            </div>
            <ul className="flex flex-col gap-2 type-body">
              {lines.map((line) => (
                <li key={line.key} className="flex items-center gap-2">
                  <ChartSwatch color={line.color} shape="block" />
                  <span className="min-w-0 flex-1 truncate">{line.label}</span>
                  <ValuedAmount
                    value={line.total.money}
                    currency={main}
                    rates={noteOf(line.total)}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}

/** The rate note of current-rate totals: the oldest rate they used. */
function noteOf(...totals: ConvertedTotal[]): RateNote {
  const dates = totals.flatMap((t) => (t.rateDate === null ? [] : [t.rateDate]));
  return dates.length === 0
    ? { rateDate: null, currentRate: false }
    : { rateDate: isoDate(new Date(Math.min(...dates) * 1000)), currentRate: false };
}
