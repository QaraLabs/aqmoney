import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { LedgerError } from "#/components/ledger-error.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { useBlocks } from "#/components/layout-parts.ts";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { PhoneMark, SettingsLink } from "#/components/phone-header.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { BarsSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { Card, CardContent, CardHeader } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import {
  FilterBar,
  FilterBarLoading,
  REPORT_FILTERS,
  useFilters,
  useFiltersToggle,
} from "#/features/filters/index.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { currentYear, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useMonthStartDay } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BudgetCard } from "./budget-card.tsx";
import { BudgetTable } from "./budget-table.tsx";
import { KeptRow, MonthSummary } from "./month-summary.tsx";

// Budget (DESIGN.md, Budget): what can still be spent, then a limit per category against what it
// took, a month at a time; or the whole year as a table. It is ZenMoney's own, so its apps show the
// same.

const route = getRouteApi("/(app)/budget/");

export function BudgetPage() {
  const state = useLedger();
  if (state.status === "ready") {
    return <Budget ledger={state.ledger} />;
  }
  return (
    <Page>
      <PageHeader>
        <PhoneMark />
        <PageHeaderTitle className="max-sm:sr-only">{m.nav_budget()}</PageHeaderTitle>
        <PageHeaderActions>
          <SettingsLink />
        </PageHeaderActions>
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : (
        <>
          <PageToolbar className="max-sm:hidden">
            <FilterBarLoading fields={REPORT_FILTERS} />
          </PageToolbar>
          <Loading />
        </>
      )}
    </Page>
  );
}

function Budget({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const yearly = search.view === "year";
  const filters = useFilters(REPORT_FILTERS);
  const filterBar = useFiltersToggle(filters.count);
  const base = ledger.instruments.get(ledger.currency);
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const month = search.month ?? now;
  // a limit covers every account, so what one account took is not measured against it
  const narrowed = filters.count > 0 ? filters.values : undefined;
  const side = base && { ledger, base, month, filters: narrowed };

  // On a phone the figures over the categories open one side at a time, while there are figures and both sides.
  const phone = usePhone();
  const { visible } = useBlocks("budget");
  const switchable =
    phone &&
    !narrowed &&
    (["safe", "expenses", "income"] as const).every((id) => visible.includes(id));
  const kind = search.kind ?? "expense";
  const locale = useSelector(localeAtom);
  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  return (
    <Page width={yearly ? "full" : "default"}>
      <PageHeader>
        <PhoneMark />
        <PageHeaderTitle>
          <span className="sr-only">
            {m.nav_budget()}
            {phone && !yearly && ` · ${formatMonth(month, locale)}`}
          </span>
          {/* a phone picks the month on the bars under the chart (`MonthSummary`) */}
          {yearly ? <BudgetYear /> : !phone && <BudgetMonth />}
        </PageHeaderTitle>
        <PageHeaderActions>
          <NewTransactionButton />
          {filterBar.toggle}
          <SettingsLink />
        </PageHeaderActions>
      </PageHeader>
      {filterBar.shown && (
        <PageToolbar>
          <FilterBar filters={filters} ledger={ledger} />
        </PageToolbar>
      )}
      {narrowed && (
        <PageToolbar className="type-label text-muted-foreground">
          {m.plan_filtered_note()}
        </PageToolbar>
      )}
      {!side ? (
        <Loading />
      ) : yearly ? (
        <BudgetTable
          ledger={ledger}
          base={side.base}
          year={search.year ?? currentYear()}
          filters={narrowed}
        />
      ) : (
        <BlocksMenu page="budget">
          <PageBlocks
            page="budget"
            blocks={{
              safe: !narrowed && (
                <MonthSummary
                  {...side}
                  kind={kind}
                  onKindChange={(next) => set({ kind: next === "income" ? next : undefined })}
                  onMonthChange={(next) => set({ month: next === now ? undefined : next })}
                  switchable={switchable}
                />
              ),
              expenses: !(switchable && kind === "income") && (
                <BudgetCard
                  key="expense"
                  kind="expense"
                  {...side}
                  lead={switchable && <KeptRow {...side} />}
                />
              ),
              income: !(switchable && kind === "expense") && (
                <BudgetCard
                  key="income"
                  kind="income"
                  {...side}
                  lead={switchable && <KeptRow {...side} />}
                />
              ),
            }}
          />
        </BlocksMenu>
      )}
    </Page>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-10 max-sm:gap-8" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="grid gap-x-12 gap-y-6 @2xl/page:grid-cols-[minmax(0,1fr)_20rem]">
          <BarsSkeleton className="h-52" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-8 w-48" />
            {[0, 1, 2, 3].map((line) => (
              <div key={line} className="flex justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-28" />
        </CardHeader>
        <CardContent>
          <RowsSkeleton count={6} compact />
        </CardContent>
      </Card>
    </div>
  );
}

// A month's budget or the year's table: the period's unit, so it is chosen where the period is, at
// the top of its picker. A year opens on the year of the month that was showing.
function UnitSwitch() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = useCurrentMonth(useMonthStartDay());
  const month = search.month ?? now;
  return (
    <SegmentedControl
      aria-label={m.plan_unit()}
      values={["month", "year"] as const}
      value={search.view === "year" ? "year" : "month"}
      onValueChange={(next) => {
        const year = Number(month.slice(0, 4));
        void navigate({
          search: (prev) => ({
            ...prev,
            view: next === "year" ? "year" : undefined,
            year: next === "year" && year !== currentYear() ? year : undefined,
          }),
          replace: true,
        });
      }}
      className="w-full *:flex-1"
    >
      <ToggleGroupItem value="month">{m.month_picker_label()}</ToggleGroupItem>
      <ToggleGroupItem value="year">{m.plan_year()}</ToggleGroupItem>
    </SegmentedControl>
  );
}

// The budget's month, with the same shortcuts as on Overview and Breakdown: `←` and `→`.
function BudgetMonth() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = useCurrentMonth(useMonthStartDay());
  const month = search.month ?? now;
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  const first = useFirstMonth();
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)), {
    ...monthStepOptions,
    enabled: first === undefined || month > first,
  });
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)), monthStepOptions);
  return (
    <MonthPicker title month={month} first={first} onMonthChange={show} header={<UnitSwitch />} />
  );
}

// The table's year, stepped like a month, with the same keys. Like the month, it stops at the
// first one with a transaction; there is nothing to plan against before it.
function BudgetYear() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = currentYear();
  const year = search.year ?? now;
  // the router would carry the table's scroll over to the new year; the table places itself
  const show = (next: number) =>
    void navigate({
      search: (prev) => ({ ...prev, year: next === now ? undefined : next }),
      resetScroll: false,
    });
  const first = useFirstMonth();
  const firstYear = first === undefined ? undefined : Number(first.slice(0, 4));
  useHotkey(shortcuts.previousMonth, () => show(year - 1), {
    ...monthStepOptions,
    enabled: firstYear === undefined || year > firstYear,
  });
  useHotkey(shortcuts.nextMonth, () => show(year + 1), monthStepOptions);
  return (
    <YearPicker title year={year} first={firstYear} onYearChange={show} header={<UnitSwitch />} />
  );
}
