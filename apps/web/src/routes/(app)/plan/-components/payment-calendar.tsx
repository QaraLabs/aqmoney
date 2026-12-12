import { CalendarBlankIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDate, formatShortDate } from "#/lib/format-date.ts";
import { movementOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { isoDate, monthRange, type Month } from "#/lib/month.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { useReminderMarkers, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

interface DayDots {
  readonly income: boolean;
  readonly expense: boolean;
  readonly transfer: boolean;
}

/** Monday-first 0..6 weekday index for an ISO date string. */
function isoWeekday(iso: string): number {
  const [y = 1970, mo = 1, d = 1] = iso.split("-").map(Number);
  const day = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return (day + 6) % 7;
}

// Monthly payment calendar: a 7-column grid showing color-coded dots on days with planned
// operations (income, expense, transfer), paired with the chronological list of planned rows
// below. Clicking a day filters the list to that date; clicking again shows the full month.
export function PaymentCalendar({ ledger, month }: { ledger: Ledger; month: Month }) {
  const locale = useSelector(localeAtom);
  const today = isoDate(new Date());
  const markers = useReminderMarkers().data;
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const range = useMemo(
    () => monthRange(month, ledger.user.monthStartDay),
    [month, ledger.user.monthStartDay],
  );
  const days = useMemo(() => eachDay(range.from, shiftDate(range.to, -1)), [range]);
  const leadingBlanks = days[0] ? isoWeekday(days[0]) : 0;

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    // 2024-01-01 is a Monday.
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2024, 0, 1 + i))));
  }, [locale]);

  const planned = useMemo(() => {
    if (!markers) return [];
    return markers
      .filter((mk) => mk.state === "planned" && mk.date >= range.from && mk.date < range.to)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [markers, range]);

  const dotsByDate = useMemo(() => {
    const map = new Map<string, DayDots>();
    for (const mk of planned) {
      const tx = transactionOf(mk, mk.date);
      const movement = movementOf(tx, ledger.accountsById);
      const prev = map.get(mk.date) ?? { income: false, expense: false, transfer: false };
      map.set(mk.date, {
        income: prev.income || movement === "income",
        expense: prev.expense || movement === "expense" || movement === "debt",
        transfer:
          prev.transfer ||
          movement === "transfer" ||
          movement === "to-savings" ||
          movement === "from-savings",
      });
    }
    return map;
  }, [planned, ledger.accountsById]);

  const listed = useMemo(
    () => (selectedDay ? planned.filter((mk) => mk.date === selectedDay) : planned),
    [planned, selectedDay],
  );

  // Group listed markers by date for clear chronological headings.
  const grouped = useMemo(() => {
    const map = new Map<string, ReminderMarker[]>();
    for (const mk of listed) {
      const group = map.get(mk.date) ?? [];
      group.push(mk);
      map.set(mk.date, group);
    }
    return [...map.entries()];
  }, [listed]);

  return (
    <div className="flex flex-col gap-3 max-sm:gap-2">
      <Card>
        <CardHeader>
          <CardTitle>{m.plan_calendar_title()}</CardTitle>
          <CardAction>
            <Button
              size="sm"
              variant="secondary"
              render={<Link to="/transactions" search={{ plan: "new" }} />}
            >
              <PlusIcon data-icon="inline-start" />
              {m.plan_calendar_add()}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-7 gap-1 text-center type-label text-muted-foreground">
            {weekdayLabels.map((label) => (
              <div key={label} className="py-1">
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingBlanks }, (_, i) => (
              <div key={`blank-${i}`} aria-hidden />
            ))}
            {days.map((date) => {
              const dots = dotsByDate.get(date);
              const isToday = date === today;
              const isSelected = selectedDay === date;
              const dayNum = Number(date.slice(8));
              return (
                <button
                  key={date}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={formatDate(date, locale)}
                  onClick={() => setSelectedDay(isSelected ? null : date)}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center gap-1 rounded-xl transition-colors outline-none hover:bg-accent",
                    isSelected && "bg-selected",
                    !isSelected && dots && "font-medium text-foreground",
                    !isSelected && !dots && "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full type-body tabular-nums",
                      isToday && "bg-primary font-medium text-primary-foreground",
                    )}
                  >
                    {dayNum}
                  </span>
                  <span className="flex h-1.5 items-center gap-0.5" aria-hidden>
                    {dots?.expense && <span className="size-1.5 rounded-full bg-foreground" />}
                    {dots?.income && <span className="size-1.5 rounded-full bg-income" />}
                    {dots?.transfer && <span className="size-1.5 rounded-full bg-transfer" />}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {selectedDay
              ? formatShortDate(selectedDay, locale)
              : m.plan_calendar_upcoming({ count: planned.length })}
          </CardTitle>
          {selectedDay && (
            <CardAction>
              <Button type="button" variant="quiet" size="sm" onClick={() => setSelectedDay(null)}>
                <XIcon data-icon="inline-start" />
                {m.overview_clear_day()}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          {grouped.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CalendarBlankIcon />
                </EmptyMedia>
                <EmptyTitle>{m.plan_calendar_empty()}</EmptyTitle>
                <EmptyDescription>{m.plan_calendar_empty_description()}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  size="sm"
                  variant="secondary"
                  render={<Link to="/transactions" search={{ plan: "new" }} />}
                >
                  <PlusIcon data-icon="inline-start" />
                  {m.plan_calendar_add()}
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="flex flex-col gap-4">
              {grouped.map(([date, items]) => (
                <section key={date} className="flex flex-col gap-1">
                  <h3 className="px-1 type-label text-muted-foreground">
                    {formatDate(date, locale)}
                  </h3>
                  <div className="-mx-3 flex flex-col">
                    {items.map((mk) => (
                      <TransactionRow
                        key={mk.id}
                        transaction={transactionOf(mk, mk.date)}
                        ledger={ledger}
                        planned={mk.date < today ? "missed" : "upcoming"}
                        render={<Link to="/transactions" search={{ plan: mk.reminder }} />}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
