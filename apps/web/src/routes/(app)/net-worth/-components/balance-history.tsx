import { IoEyeOff } from "react-icons/io5";
import { areaY, crosshair, defineChart, lineY } from "@tanstack/charts";
import { createChartCursor, cursorHost } from "@tanstack/charts/cursor";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useSyncExternalStore, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import {
  AREA_OPACITY,
  chartTheme,
  crosshairRule,
  focusRing,
  money,
} from "#/components/charts/chart-theme.ts";
import { AccountGlyph } from "#/components/account-glyph.tsx";
import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { BalanceBlock, BalanceGroup, BalanceHistoryRows, BalanceRow } from "../-lib/trends.ts";

// Balance history (DESIGN.md, Net worth): one card per account group, as the accounts panel groups
// them: cards and accounts, savings, loans and reserves.
// Each card has its overall row,
// then a row per account, largest first, and its own crosshair: hovering or arrowing through any
// of its rows moves it in all of them, and every row reads out its balance on that day (the last
// day when nothing is hovered); the other cards are left alone. Rows share the controller by date,
// not by pixels, so each keeps its own scale. An account row starts with the account's glyph, as in
// the accounts panel; an overall row has none.
//
// A group whose balances are hidden (DESIGN.md, Hiding balances) keeps its card and rows, so the
// page does not jump, but its figures are dots and its lines are not drawn: a line's shape shows
// how a hidden balance moved as plainly as a figure would.

const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

type Cursor = ReturnType<typeof createChartCursor<Date, number>>;

const title = (group: BalanceGroup): string =>
  ({
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    loans: m.accounts_group_loans(),
    reserves: m.accounts_group_reserves(),
  })[group];

const overallLabel = (group: BalanceGroup): string =>
  ({
    accounts: m.analytics_all_accounts(),
    savings: m.analytics_all_savings(),
    loans: m.analytics_all_loans(),
    reserves: m.analytics_all_reserves(),
  })[group];

export function BalanceHistory({
  history,
  ledger,
  currency,
  concealed,
  openable,
  onOpen,
}: {
  history: BalanceHistoryRows;
  ledger: Ledger;
  currency: CurrencyInfo;
  /** Groups whose balances are hidden on this device. */
  concealed: ReadonlySet<AccountGroup>;
  /** The accounts whose name opens them. */
  openable: ReadonlySet<string>;
  onOpen: (account: string) => void;
}) {
  return history.blocks.map((block) => (
    <BalanceBlockCard
      key={block.group}
      block={block}
      dates={history.dates}
      ledger={ledger}
      currency={currency}
      hidden={concealed.has(block.group)}
      openable={openable}
      onOpen={onOpen}
    />
  ));
}

function BalanceBlockCard({
  block,
  dates,
  ledger,
  currency,
  hidden,
  openable,
  onOpen,
}: {
  block: BalanceBlock;
  dates: ReadonlyArray<string>;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
  openable: ReadonlySet<string>;
  onOpen: (account: string) => void;
}) {
  const locale = useSelector(localeAtom);
  const [showArchived, setShowArchived] = useState(false);
  const accounts = block.accounts.filter((row) => showArchived || !row.account?.archive);
  const cursor = useMemo(() => createChartCursor<Date, number>(), []);
  const state = useSyncExternalStore(cursor.subscribe, cursor.getState, () => null);
  const hovered =
    state?.anchor === "value" && state.value.x !== undefined
      ? state.value.x.toISOString().slice(0, 10)
      : null;
  const index = hovered === null ? dates.length - 1 : dates.indexOf(hovered);
  const day = dates[index] ?? dates.at(-1) ?? "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {m.block_balance_history()} · {title(block.group)}
        </CardTitle>
        <CardAction
          className="flex items-center gap-1.5 type-label font-normal text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          {hidden ? (
            <>
              <IoEyeOff aria-hidden className="size-4" />
              {m.analytics_history_hidden()}
            </>
          ) : (
            m.analytics_reading({ date: formatDate(day, locale) })
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {[block.overall, ...accounts].map((row) => (
          <HistoryRow
            key={row.key}
            row={row}
            dates={dates}
            index={index}
            cursor={cursor}
            label={row.kind === "group" ? overallLabel(block.group) : (row.account?.title ?? "")}
            archived={row.account?.archive === true}
            currency={row.native ? ledger.currencyOf(row.native[0]?.instrument ?? 0) : currency}
            displayCurrency={currency}
            hidden={hidden}
            onOpen={
              row.account && openable.has(row.account.id)
                ? () => onOpen(row.account?.id ?? "")
                : undefined
            }
          />
        ))}
        {block.accounts.some((row) => row.account?.archive) && (
          <div className="-ml-3 self-start sm:-ml-3.5">
            <ArchivedToggle open={showArchived} onChange={setShowArchived} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function HistoryRow({
  row,
  dates,
  index,
  cursor,
  label,
  archived,
  currency,
  displayCurrency,
  hidden,
  onOpen,
}: {
  row: BalanceRow;
  dates: ReadonlyArray<string>;
  index: number;
  cursor: Cursor;
  label: string;
  /** An archived account that held something during the period says so after its name. */
  archived: boolean;
  currency: CurrencyInfo;
  displayCurrency: CurrencyInfo;
  hidden: boolean;
  onOpen: (() => void) | undefined;
}) {
  const locale = useSelector(localeAtom);
  const overall = row.kind === "group";
  // savings in the savings colour, loans in the negative one, cards and accounts in plain ink
  const color =
    row.group === "savings" ? money.savings : row.group === "loans" ? money.negative : money.ink;
  const definition = useMemo(() => {
    const points = row.values.map((v, i) => ({
      key: dates[i] ?? "",
      date: chartDate(dates[i] ?? ""),
      value: fromUnits(v.units),
    }));
    // Only the overall row carries a line; an account row is a quiet area, so a card of many rows
    // reads as one headline trend over a set of shapes instead of a stack of bright strokes.
    const area = {
      x: "date",
      y: "value",
      key: "key",
      fill: color,
      fillOpacity: AREA_OPACITY,
    } as const;
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        ...(overall
          ? [
              decorative(areaY(points, area)),
              lineY(points, { x: "date", y: "value", key: "key", stroke: color, strokeWidth: 1.5 }),
            ]
          : [areaY(points, area)]),
      ],
      scales: {
        x: { scale: scaleUtc, axis: false },
        y: { scale: scaleLinear, axis: false },
      },
      margin: { top: 4, bottom: 0, left: 0, right: 0 },
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, radius: 3, stroke: color },
      cursor: { use: cursorHost, controller: cursor, mode: "focus", match: "x" },
    });
  }, [row, dates, color, overall, cursor]);

  // a row in its own currency reads out natively; an overall row mixes currencies, so in the display one
  const native = row.native?.[index];
  const value = native ?? row.values[index];
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,15rem)_minmax(0,1fr)] items-center gap-4 max-sm:grid-cols-1 max-sm:gap-1",
        overall && "mb-2",
      )}
    >
      <div className="relative flex min-w-0 items-center gap-3">
        {row.account && <AccountGlyph account={row.account} savings={row.group === "savings"} />}
        <div className="flex min-w-0 flex-col">
          <span
            className={cn(
              "truncate",
              overall ? "type-body" : "type-label font-normal text-muted-foreground",
            )}
          >
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className="cursor-pointer outline-none after:absolute after:-inset-x-2 after:-inset-y-0.5 after:rounded-xl after:transition-colors hover:after:bg-accent focus-visible:after:ring-2 focus-visible:after:ring-ring"
              >
                {label}
              </button>
            ) : (
              label
            )}
            {archived && <span className="text-faint"> · {m.accounts_archived()}</span>}
          </span>
          {value && (
            <Amount
              value={value}
              currency={native ? currency : displayCurrency}
              tone={value.units < 0 ? "negative" : "plain"}
              size={overall ? "title" : "body"}
              hidden={hidden}
            />
          )}
        </div>
      </div>
      {hidden ? (
        // the plot's box, empty: the row keeps its height and the card its layout
        <div aria-hidden className={cn("rounded-xl bg-muted/40", overall ? "h-16" : "h-11")} />
      ) : (
        <ChartFrame className="rounded-xl bg-muted/40">
          <Chart
            definition={definition}
            height={overall ? 64 : 44}
            initialWidth={720}
            ariaLabel={m.analytics_history_row({
              name: label,
              from: formatDate(dates[0] ?? "", locale),
              to: formatDate(dates.at(-1) ?? "", locale),
            })}
          />
        </ChartFrame>
      )}
    </div>
  );
}
