import { CalendarBlankIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { createContext, use, useMemo, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Calendar, CalendarDayButton } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { movementOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import type { Agenda } from "../-lib/agenda.ts";

// The Schedule's calendar (DESIGN.md, Plans): a way to move through the agenda, never a second list.
// A day with plans has a dot for each kind of them (an expense in ink, income, a transfer), and
// picking a day scrolls the agenda to it and highlights it there; picking it again lets go of it.
// Looking through the months changes nothing.

type Dot = "expense" | "income" | "transfer";
const DOTS: readonly Dot[] = ["expense", "income", "transfer"];

interface DayPlans {
  readonly count: number;
  readonly dots: ReadonlySet<Dot>;
}

const PlansContext = createContext<ReadonlyMap<string, DayPlans>>(new Map());

export interface ScheduleCalendarProps {
  agenda: Agenda;
  ledger: Ledger;
  day: string | undefined;
  onDayChange: (day: string | undefined) => void;
}

export function ScheduleCalendar({ agenda, ledger, day, onDayChange }: ScheduleCalendarProps) {
  const locale = useSelector(localeAtom);
  const plans = useMemo(() => {
    const byDay = new Map<string, { count: number; dots: Set<Dot> }>();
    for (const t of [...agenda.missed, ...agenda.days.flatMap((group) => group.transactions)]) {
      const entry = byDay.get(t.date) ?? { count: 0, dots: new Set<Dot>() };
      const movement = movementOf(t, ledger.accountsById);
      entry.count += 1;
      entry.dots.add(
        movement === "income"
          ? "income"
          : movement === "expense" || movement === "debt"
            ? "expense"
            : "transfer",
      );
      byDay.set(t.date, entry);
    }
    return byDay;
  }, [agenda, ledger.accountsById]);

  // the month follows a day picked elsewhere (Back, a link); paging is the calendar's own
  const [shown, setShown] = useState({ day, month: day ? dateOf(day) : new Date() });
  if (shown.day !== day) setShown({ day, month: day ? dateOf(day) : shown.month });
  const picked = day === undefined ? 0 : (plans.get(day)?.count ?? 0);
  const options = calendarOptions(locale);

  return (
    <PlansContext value={plans}>
      <Calendar
        mode="single"
        className="w-full"
        selected={day === undefined ? undefined : dateOf(day)}
        onSelect={(date) => onDayChange(date && isoDate(date))}
        month={shown.month}
        onMonthChange={(month) => setShown({ day, month })}
        {...options}
        labels={{
          ...options.labels,
          labelDayButton: (date, modifiers) => {
            const count = plans.get(isoDate(date))?.count;
            const label = options.labels.labelDayButton(date, modifiers);
            return count ? `${label}, ${m.plan_day_count({ count })}` : label;
          },
        }}
        components={{ DayButton: PlanDayButton }}
      />
      {day !== undefined && (
        <p role="status" className="px-4 pb-4 type-label text-muted-foreground">
          {picked > 0
            ? m.plan_day_planned({ count: picked, date: formatShortDate(day, locale) })
            : m.plan_day_none({ date: formatShortDate(day, locale) })}
        </p>
      )}
    </PlansContext>
  );
}

function PlanDayButton({ children, ...props }: React.ComponentProps<typeof CalendarDayButton>) {
  const dots = use(PlansContext).get(isoDate(props.day.date))?.dots;
  return (
    <CalendarDayButton {...props}>
      {children}
      {dots && (
        <i aria-hidden className="absolute bottom-1.5 flex gap-0.5">
          {DOTS.filter((dot) => dots.has(dot)).map((dot) => (
            <i
              key={dot}
              className={cn(
                "size-1 rounded-full",
                // a chosen day's fill takes the dots' colours in
                props.modifiers.selected
                  ? "bg-primary-foreground"
                  : dot === "income"
                    ? "bg-income"
                    : dot === "transfer"
                      ? "bg-transfer"
                      : "bg-foreground",
              )}
            />
          ))}
        </i>
      )}
    </CalendarDayButton>
  );
}

/** The calendar behind a button, where there is no room for it beside the agenda. */
export function ScheduleCalendarButton({ onDayChange, ...props }: ScheduleCalendarProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" />}>
        <CalendarBlankIcon data-icon="inline-start" />
        {m.plan_calendar_title()}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto gap-0 p-0">
        <ScheduleCalendar
          {...props}
          onDayChange={(day) => {
            onDayChange(day);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
