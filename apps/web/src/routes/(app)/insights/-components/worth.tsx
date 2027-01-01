import { areaY, crosshair, defineChart, dot, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import type { IconType } from "react-icons";
import { IoCard, IoChevronForward, IoLayers, IoPerson } from "react-icons/io5";

import {
  AccountLines,
  groupTitle,
  PeopleLines,
  useAccountsPanel,
} from "#/components/blocks/accounts-panel/index.ts";
import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import {
  chartTheme,
  clearOf,
  crosshairRule,
  dayLabels,
  fadingFill,
  focusRing,
  grid,
  insideLabels,
  LINE_WIDTH,
  money,
  openPlotMargin,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { HandCoinsIcon, PiggyBankIcon } from "#/components/icons.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { HeroAmount } from "#/components/money/hero-amount.tsx";
import { Row, RowContent, RowTitle } from "#/components/row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { CardLines } from "#/components/ui/card.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useWorth } from "@aqmoney/core/insights/use-insights.ts";
import type { Range } from "@aqmoney/core/insights/use-insights.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits, money as moneyOf, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Subject } from "./insights-page.tsx";

const PERIODS: Record<Range, () => string> = {
  month: m.range_1m,
  quarter: m.range_3m,
  year: m.range_1y,
  all: m.range_all,
};
const ORDER = ["month", "quarter", "year", "all"] as const;

/** What a group held on a day; with none, everything owned less everything owed. */
const worthOf = (day: NetWorthDay, group: AccountGroup | undefined) =>
  group === undefined ? day.total : (day.byGroup.get(group) ?? moneyOf(0, day.total.instrument));

/** The groups with anything in them on these days. */
const groupsIn = (days: ReadonlyArray<NetWorthDay>) =>
  ACCOUNT_GROUPS.filter((group) => days.some((day) => worthOf(day, group).units !== 0));

/** What there is, how it changed and its line over a period of the reader's choice: of everything, or of one kind of account. */
export function Worth({
  group,
  range,
  onRangeChange,
  ...subject
}: Subject & {
  group: AccountGroup | undefined;
  range: Range;
  onRangeChange: (range: Range) => void;
}) {
  const { ledger } = subject;
  const concealed = useSelector(hiddenGroups.atom);
  const { days } = useWorth(subject, range, undefined);
  const [opening, today] = [days?.[0], days?.at(-1)];
  if (!days || !opening || !today) {
    return null;
  }
  // the whole sums every group, so it is dots while one of them is
  const hidden = (group ? [group] : groupsIn(days)).some((each) => concealed.includes(each));
  const change = subtractMoney(worthOf(today, group), worthOf(opening, group));
  return (
    <div className="flex flex-col gap-3 pt-3">
      <div className="flex flex-col items-center gap-0.5 text-center">
        {/* a page of one kind is named in its header */}
        {!group && <h2 className="type-title">{m.nav_networth()}</h2>}
        <HeroAmount value={worthOf(today, group)} ledger={ledger} hidden={hidden} whole />
        <Amount
          value={change}
          currency={ledger.currencyOf(change.instrument)}
          size="inherit"
          tone={hidden || change.units === 0 ? "muted" : change.units < 0 ? "negative" : "income"}
          signed
          whole
          hidden={hidden}
          className="text-[0.9375rem]/5"
        />
      </div>
      <div className="h-45">
        {!hidden && <WorthLine days={days} group={group} ledger={ledger} />}
      </div>
      <SegmentedControl
        aria-label={m.period_picker_label()}
        values={ORDER}
        value={range}
        onValueChange={onRangeChange}
        className="w-full"
      >
        {ORDER.map((each) => (
          <ToggleGroupItem key={each} value={each} className="flex-1">
            {PERIODS[each]()}
          </ToggleGroupItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

const FILL = "worth";
const HEIGHT = 180;

function WorthLine({
  days,
  group,
  ledger,
}: {
  days: ReadonlyArray<NetWorthDay>;
  group: AccountGroup | undefined;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const points = days.map((day) => {
      const value = worthOf(day, group);
      return {
        key: day.date,
        // the chart's time scale counts in UTC midnights
        at: new Date(`${day.date}T00:00:00Z`),
        value,
        height: fromUnits(value.units),
      };
    });
    const lowest = Math.min(...points.map((p) => p.height));
    const clear = clearOf(
      points.map((p) => p.height),
      HEIGHT,
    );
    const [first, last] = [points[0], points.at(-1)];
    return defineChart({
      gradients: [fadingFill(FILL, money.ink)],
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        decorative(
          areaY(points, {
            x: "at",
            y1: lowest,
            y2: "height",
            fill: `url(#${FILL})`,
            fillOpacity: 1,
          }),
        ),
        lineY(points, {
          x: "at",
          y: "height",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
        }),
        ...(last ? [decorative(dot([last], { x: "at", y: "height", r: 4, fill: money.ink }))] : []),
      ],
      scales: {
        x: {
          scale: scaleUtc,
          side: "top",
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: first && last && first !== last ? [first.at, last.at] : [],
              format: (at: Date) => formatShortDate(at.toISOString().slice(0, 10), locale),
            },
            tickLabels: {
              ...dayLabels,
              anchor: ({ index }: { index: number }) => (index === 0 ? "start" : "end"),
            },
          },
        },
        y: {
          scale: scaleLinear,
          grid,
          axis: {
            line: false,
            ticks: {
              size: 0,
              count: 3,
              format: (v: number) => (clear(v) ? formatCompact(v, locale) : ""),
            },
            tickLabels: insideLabels,
          },
        },
      },
      margin: openPlotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.ink },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [days, group, locale]);
  const name = group ? groupTitle[group]() : m.nav_networth();
  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={HEIGHT}
        ariaLabel={name}
        renderTooltipBody={({ points }) => {
          const point = points[0]?.datum;
          return (
            point && (
              <ChartTooltip>
                <ChartTooltipTitle>{formatDate(point.key, locale)}</ChartTooltipTitle>
                <ChartTooltipRow>
                  <ChartTooltipLabel>{name}</ChartTooltipLabel>
                  <Amount
                    value={point.value}
                    currency={ledger.currencyOf(point.value.instrument)}
                    size="label"
                  />
                </ChartTooltipRow>
              </ChartTooltip>
            )
          );
        }}
      />
    </ChartFrame>
  );
}

const groupIcon: Record<AccountGroup, IconType> = {
  accounts: IoCard,
  savings: PiggyBankIcon,
  debts: IoPerson,
  loans: HandCoinsIcon,
  reserves: IoLayers,
};

/** What everything is made of: a row for each kind of account, and a press opens it. */
export function WorthGroups({ range, ...subject }: Subject & { range: Range }) {
  const { ledger } = subject;
  const concealed = useSelector(hiddenGroups.atom);
  const { days } = useWorth(subject, range, undefined);
  const today = days?.at(-1);
  return (
    days &&
    today && (
      <CardLines className="[--line-from:--spacing(13.5)]">
        {groupsIn(days).map((group) => {
          const Icon = groupIcon[group];
          const value: Money = worthOf(today, group);
          return (
            <Row
              key={group}
              className="min-h-13 gap-3.5 rounded-none px-4"
              render={
                <Link from="/insights/" to="/insights" search={(prev) => ({ ...prev, group })} />
              }
            >
              <Icon aria-hidden className="size-6 shrink-0 p-0.5 text-muted-foreground" />
              <RowContent>
                <RowTitle>{groupTitle[group]()}</RowTitle>
              </RowContent>
              <Amount
                value={value}
                currency={ledger.currencyOf(value.instrument)}
                whole
                hidden={concealed.includes(group)}
              />
              <IoChevronForward aria-hidden className="-ml-1 size-4 shrink-0 text-faint" />
            </Row>
          );
        })}
      </CardLines>
    )
  );
}

/** The accounts of one kind, under its line. */
export function GroupAccounts({ group, ledger }: { group: AccountGroup; ledger: Ledger }) {
  const { groups, debts } = useAccountsPanel(ledger);
  const hidden = useSelector(hiddenGroups.atom).includes(group);
  const shown = groups.find((each) => each.group === group);
  return group === "debts" ? (
    <PeopleLines ledger={ledger} debts={debts} hidden={hidden} />
  ) : (
    shown && <AccountLines group={shown} ledger={ledger} hidden={hidden} />
  );
}
