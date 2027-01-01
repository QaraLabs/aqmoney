import { IoCalendarClear } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { createContext, use, useMemo, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Calendar, CalendarDayButton } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { movementOf } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Agenda } from "@aqmoney/core/schedule/agenda.ts";

// The Schedule's calendar (DESIGN.md, Schedule): a way to move through the agenda, never a second list.
// A day has a dot for each of its operations, in the colour its row has in the agenda: a missed one
// in caution, the others by their amount (an expense in ink, income, a transfer). Picking a day
// scrolls the agenda to it and highlights it there; picking it again lets go of it. Looking through
// the months changes nothing.

const DOT = {
  missed: "bg-caution",
  expense: "bg-foreground",
  income: "bg-income",
  transfer: "bg-transfer",
};
type Dot = keyof typeof DOT;
/** As many dots as fit under a date; the rest are in the agenda. */
const DOTS_SHOWN = 4;

interface DayPlans {
  readonly missed: boolean;
  readonly dots: ReadonlyArray<Dot>;
}

const PlansContext = createContext<ReadonlyMap<string, DayPlans>>(new Map());

/** Across a phone the days stand apart, each a circle still. */
const ACROSS = {
  day: "group/day relative flex flex-1 justify-center select-none *:w-(--cell-size)",
  today: "*:not-data-[selected-single=true]:bg-muted",
};

export interface ScheduleCalendarProps {
  agenda: Agenda;
  ledger: Ledger;
  day: string | undefined;
  onDayChange: (day: string | undefined) => void;
  /** From edge to edge of a phone's page. */
  across?: boolean;
  className?: string;
}

export function ScheduleCalendar({
  agenda,
  ledger,
  day,
  onDayChange,
  across = false,
  className,
}: ScheduleCalendarProps) {
  const locale = useSelector(localeAtom);
  const plans = useMemo(() => {
    const byDay = new Map<string, { missed: boolean; dots: Array<Dot> }>();
    const add = (t: Transaction, dot: Dot) => {
      const entry = byDay.get(t.date) ?? { missed: false, dots: [] };
      entry.missed ||= dot === "missed";
      entry.dots.push(dot);
      byDay.set(t.date, entry);
    };
    for (const t of agenda.missed) {
      add(t, "missed");
    }
    for (const t of agenda.days.flatMap((group) => group.transactions)) {
      const movement = movementOf(t, ledger.accountsById);
      add(
        t,
        movement === "income"
          ? "income"
          : movement === "expense" || movement === "debt"
            ? "expense"
            : "transfer",
      );
    }
    return byDay;
  }, [agenda, ledger.accountsById]);

  // the month follows a day picked elsewhere (Back, a link); paging is the calendar's own
  const [shown, setShown] = useState(() => ({ day, month: day ? dateOf(day) : new Date() }));
  if (shown.day !== day) {
    setShown({ day, month: day ? dateOf(day) : shown.month });
  }
  const picked = day === undefined ? 0 : (plans.get(day)?.dots.length ?? 0);
  const options = calendarOptions(locale);

  return (
    <PlansContext value={plans}>
      <Calendar
        mode="single"
        className={cn("w-full", className)}
        {...(across && { classNames: ACROSS })}
        selected={day === undefined ? undefined : dateOf(day)}
        onSelect={(date) => onDayChange(date && isoDate(date))}
        month={shown.month}
        onMonthChange={(month) => setShown({ day, month })}
        {...options}
        labels={{
          ...options.labels,
          labelDayButton: (date, modifiers) => {
            const label = options.labels.labelDayButton(date, modifiers);
            const plan = plans.get(isoDate(date));
            if (!plan) {
              return label;
            }
            const count = m.plan_day_count({ count: plan.dots.length });
            return plan.missed
              ? `${label}, ${count}, ${m.plan_missed_title()}`
              : `${label}, ${count}`;
          },
        }}
        components={{ DayButton: PlanDayButton }}
      />
      {day !== undefined && (
        // the agenda shows a day's plans; only a day without any needs saying so
        <p
          role="status"
          className={
            picked > 0 ? "sr-only" : "px-3 py-3 text-center type-label text-muted-foreground"
          }
        >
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
        <i aria-hidden className="absolute bottom-1 flex gap-0.5">
          {dots.slice(0, DOTS_SHOWN).map((dot, at) => (
            <i
              // a day's dots are all alike but for their colour
              key={at}
              className={cn(
                "size-1.5 rounded-full",
                // a chosen day's fill takes the dots' colours in
                props.modifiers.selected ? "bg-primary-foreground" : DOT[dot],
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
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={<Button variant="quiet" size="icon" aria-label={m.plan_calendar_title()} />}
            />
          }
        >
          <IoCalendarClear />
        </TooltipTrigger>
        <TooltipContent>{m.plan_calendar_title()}</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-auto gap-0 p-0">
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
