import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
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
import { StatRow, StatRowLabel, StatRows, StatRowValue } from "#/components/stat.tsx";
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
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate, formatMonthInText } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { lengthText } from "@aqmoney/core/lib/runway.ts";
import { DEFAULT_SPAN, SPANS, useProjection } from "@aqmoney/core/projections/use-projection.ts";
import type { Span } from "@aqmoney/core/projections/use-projection.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { HorizonChart } from "./horizon-chart.tsx";
import { Plans } from "./plans.tsx";
import { RunwayCard } from "./runway-card.tsx";

// Projections (DESIGN.md, Projections). The figures are `useProjection`'s, as in the iPhone app.

const route = getRouteApi("/(app)/projections/");

export function ProjectionsPage() {
  const state = useLedger();
  const base =
    state.status === "ready" ? state.ledger.instruments.get(state.ledger.currency) : undefined;
  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/insights" />} />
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

function Projections({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const { years = DEFAULT_SPAN, plan: open } = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const found = useProjection({ ledger, base }, years);
  if (found === undefined) {
    return <ProjectionsSkeleton />;
  }
  if (found === null) {
    return <ShortHistory />;
  }
  const { hidden, first, last, change, livingAt } = found;
  const months = years * 12;
  const currency = ledger.currencyOf(base.id);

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
                      value={found.expected}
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
                  {found.out !== null && (
                    <p className="text-negative">
                      {m.projection_out({ month: formatMonthInText(found.out, locale) })}
                    </p>
                  )}
                </div>
                <HorizonChart
                  past={found.past}
                  months={found.ahead}
                  livingAt={livingAt}
                  currency={currency}
                  hidden={hidden}
                />
                <StatRows>
                  {found.parts.map(({ label, value, signed }) => (
                    <StatRow key={label}>
                      <StatRowLabel>{label}</StatRowLabel>
                      <StatRowValue>
                        <Amount
                          value={value}
                          currency={currency}
                          tone={
                            hidden || !signed ? "plain" : value.units < 0 ? "negative" : "income"
                          }
                          signed={signed}
                          hidden={hidden}
                        />
                      </StatRowValue>
                    </StatRow>
                  ))}
                </StatRows>
                {found.notes.map((note) => (
                  <p key={note} className="type-label font-normal text-muted-foreground">
                    {note}
                  </p>
                ))}
              </CardContent>
            </Card>
          ),
          loans: found.loans && (
            <Card>
              <CardHeader>
                <CardTitle>{m.projection_loans()}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <StatRows>
                  {found.loans.map(({ label, when }) => (
                    <StatRow key={label}>
                      <StatRowLabel>{label}</StatRowLabel>
                      <StatRowValue>{when}</StatRowValue>
                    </StatRow>
                  ))}
                </StatRows>
                <p className="type-label font-normal text-muted-foreground">
                  {m.projection_loans_about()}
                </p>
              </CardContent>
            </Card>
          ),
          plans: (
            <Plans
              plans={found.events}
              offered={found.offered}
              open={open}
              onOpen={(id) => void navigate({ search: (prev) => ({ ...prev, plan: id }) })}
              ledger={ledger}
              now={found.now}
              hidden={hidden}
            />
          ),
          runway: livingAt(0).units > 0 && (
            <RunwayCard
              today={found.today}
              money={first.expected}
              later={last}
              living={livingAt(0)}
              livingLater={livingAt(months)}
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
    <div className="flex flex-col gap-10 max-sm:gap-8" aria-busy aria-label={m.status_loading()}>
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
