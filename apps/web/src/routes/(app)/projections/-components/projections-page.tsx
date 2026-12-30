import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { IoTelescope } from "react-icons/io5";

import { LedgerError } from "#/components/ledger-error.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { PageBack } from "#/components/page-back.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
} from "#/components/page.tsx";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { BarsSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups, projection } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate, formatMonthInText } from "@aqmoney/core/lib/format-date.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { averageMoney, roundUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthOf, shiftMonth } from "@aqmoney/core/lib/month.ts";
import { convertAt } from "@aqmoney/core/lib/rates.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { interestTagIds } from "../../net-worth/-lib/savings.ts";
import {
  about,
  LEAST_MONTHS,
  leftFor,
  loanEnds,
  pastMoney,
  project,
  reaches,
  spreadOf,
} from "../-lib/projection.ts";
import { lengthText, typicalExpenses } from "@aqmoney/core/lib/runway.ts";
import { DEFAULT_SPAN, SPANS } from "../-lib/view.ts";
import type { Span } from "../-lib/view.ts";
import { Assumptions, leftRange } from "./assumptions.tsx";
import { HorizonChart } from "./horizon-chart.tsx";
import { Plans } from "./plans.tsx";
import { RunwayCard } from "./runway-card.tsx";

// Projections (DESIGN.md, Projections): where the money on accounts and in savings goes if things stay as they
// were in the past year, and what changes it. Everything is computed here, from the reader's own data.

const route = getRouteApi("/(app)/projections/");

export function ProjectionsPage() {
  const state = useLedger();
  const base =
    state.status === "ready" ? state.ledger.instruments.get(state.ledger.currency) : undefined;
  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/overview" />} />
        <PageHeaderTitle>{m.nav_projections()}</PageHeaderTitle>
        <PageHeaderControls>
          <Badge variant="secondary">{m.projection_experimental()}</Badge>
        </PageHeaderControls>
        <PageHeaderActions>
          <NewTransactionButton />
        </PageHeaderActions>
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : state.status === "ready" && base ? (
        <Projections ledger={state.ledger} base={base} />
      ) : (
        <ProjectionsSkeleton />
      )}
    </Page>
  );
}

const setLeft = (next: Money | null) => projection.set({ ...projection.atom.get(), left: next });

function Projections({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const { years = DEFAULT_SPAN, plan: open } = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const tried = useSelector(projection.atom);
  const hidden = useSelector(
    hiddenGroups.atom,
    (groups) => groups.includes("accounts") || groups.includes("savings"),
  );
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -12), now, today);

  const past = useMemo(() => {
    const first = all && firstDatedDay(all);
    if (!all || first === undefined) {
      return undefined;
    }
    const accounts = [...ledger.accountsById.values()];
    const typical = typicalExpenses(all, ctx, today);
    return {
      loans: loanEnds(accounts, all, now),
      living: { units: roundUnits(typical, 0), instrument: base.id },
      converted: accounts.some(
        (a) =>
          !a.archive &&
          a.instrument !== base.id &&
          (accountGroup(a) === "accounts" || accountGroup(a) === "savings"),
      ),
      money:
        first === null
          ? null
          : pastMoney({
              accounts,
              transactions: all,
              ctx,
              interestTags: interestTagIds(ledger.tags),
              today,
              first,
            }),
    };
  }, [all, ledger, ctx, today, now, base.id]);
  const money = past?.money;
  const months = years * 12;
  // drawn from the past alone, so nothing the reader tries computes it again
  const spread = useMemo(() => money && spreadOf(money.left, months), [money, months]);

  if (!past) {
    return <ProjectionsSkeleton />;
  }
  if (!money || !spread || money.left.length < LEAST_MONTHS) {
    return <ShortHistory />;
  }
  const currency = ledger.currencyOf(base.id);
  const inBase = (value: Money) => convertAt(value, today, ctx.rates).money;
  const average = {
    units: roundUnits(averageMoney(base.id, money.left)?.units ?? 0, 0),
    instrument: base.id,
  };
  const left = tried.left ? inBase(tried.left) : average;
  const growth = tried.growth ?? money.growth;
  const plans = tried.plans.filter((p) => p.on).map((p) => ({ ...p, amount: inBase(p.amount) }));
  const ahead = project(money, { left, growth, plans }, spread, { today, now, months });
  const [first, last] = [ahead[0], ahead.at(-1)];
  if (!first || !last) {
    return null;
  }
  const range = leftRange(average, past.living);
  const expected = about(last.expected);
  const change = about(subtractMoney(last.expected, first.expected));
  const out = first.expected.units > 0 ? reaches(ahead, 0) : null;

  return (
    <BlocksMenu page="projections">
      <PageBlocks
        page="projections"
        blocks={{
          projection: (
            <Card>
              <CardHeader className="flex flex-wrap justify-between">
                <CardTitle>{m.projection_title()}</CardTitle>
                <SegmentedControl
                  aria-label={m.projection_span()}
                  values={SPANS.map(String)}
                  value={String(years)}
                  onValueChange={(next) => {
                    const span = SPANS.find((s) => String(s) === next);
                    void navigate({
                      search: (prev) => ({
                        ...prev,
                        years: span === DEFAULT_SPAN ? undefined : span,
                      }),
                      replace: true,
                    });
                  }}
                  className="max-sm:w-full"
                >
                  {SPANS.map((span: Span) => (
                    <ToggleGroupItem key={span} value={String(span)}>
                      {lengthText(span * 12)}
                    </ToggleGroupItem>
                  ))}
                </SegmentedControl>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <div className="flex flex-col gap-1">
                  <p className="text-muted-foreground">
                    {m.projection_expected_on({ date: formatDate(last.date, locale) })}
                  </p>
                  <div className="flex min-h-7 flex-wrap items-center gap-3">
                    <Amount
                      value={expected}
                      currency={currency}
                      tone={last.expected.units < 0 && !hidden ? "negative" : "plain"}
                      size="headline"
                      hidden={hidden}
                    />
                    <DeltaPill tone={hidden ? "neutral" : change.units < 0 ? "negative" : "income"}>
                      <Amount
                        value={change}
                        currency={currency}
                        tone={hidden ? "plain" : change.units < 0 ? "negative" : "income"}
                        size="label"
                        signed
                        hidden={hidden}
                      />
                    </DeltaPill>
                  </div>
                  {out !== null && (
                    <p className="text-negative">
                      {m.projection_out({
                        month: formatMonthInText(
                          monthOf(ahead[Math.ceil(out)]?.date ?? last.date),
                          locale,
                        ),
                      })}
                    </p>
                  )}
                </div>
                <HorizonChart
                  past={money}
                  months={ahead}
                  living={past.living}
                  currency={currency}
                  hidden={hidden}
                  onEnd={(units) => setLeft(range.fit(leftFor(units, last, left)))}
                />
                <Assumptions
                  left={left}
                  average={average}
                  averageOf={money.left.length}
                  range={range}
                  changedLeft={tried.left !== null}
                  onLeft={setLeft}
                  growth={growth}
                  past={money}
                  changedGrowth={tried.growth !== null}
                  onGrowth={(next) => projection.set({ ...projection.atom.get(), growth: next })}
                  currency={currency}
                  hidden={hidden}
                />
                {past.converted && (
                  <p className="type-label font-normal text-muted-foreground">
                    {m.projection_about()}
                  </p>
                )}
              </CardContent>
            </Card>
          ),
          plans: (
            <Plans
              plans={tried.plans}
              open={open}
              onOpen={(id) => void navigate({ search: (prev) => ({ ...prev, plan: id }) })}
              loans={past.loans}
              ledger={ledger}
              now={now}
              months={months}
              hidden={hidden}
            />
          ),
          runway: past.living.units > 0 && (
            <RunwayCard
              today={today}
              money={first.expected}
              later={last}
              living={past.living}
              currency={currency}
              hidden={hidden}
            />
          ),
        }}
      />
    </BlocksMenu>
  );
}

function ShortHistory() {
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IoTelescope />
        </EmptyMedia>
        <EmptyTitle>{m.projection_short()}</EmptyTitle>
        <EmptyDescription>{m.projection_short_about()}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function ProjectionsSkeleton() {
  return (
    <div className="flex flex-col gap-10 max-sm:gap-0" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-64" />
          </div>
          <BarsSkeleton className="h-95" />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <RowsSkeleton count={3} />
        </CardContent>
      </Card>
    </div>
  );
}
