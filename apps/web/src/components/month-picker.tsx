import { IoChevronBack, IoChevronDown, IoChevronForward } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useRef, useState } from "react";

import { PeriodStepper } from "#/components/period-stepper.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { formatShortMonth } from "@aqmoney/core/lib/format-date.ts";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { currentYear, monthSchema, shiftUnit, unitStart } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitName, unitTick } from "@aqmoney/core/lib/period-label.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { useMonthStartDay } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The month a screen shows (DESIGN.md, Period control): the month's name in the period stepper,
// the previous and next month on its ends. It is as wide as the locale's longest month name, so
// stepping through months never moves the arrows; given a wider box (`w-full` on a phone) the name
// takes the room between them. The name opens a picker to jump straight to any month: a year
// stepper over the twelve months, the current month ringed, the chosen one filled, and "This
// month" at the foot. Every month from `first` on can be picked, with data or without: `first` is
// the month of the oldest transaction, and the step back and the months before it are disabled, as
// nothing is there. The screen owns the month (a URL search param) and the `←` `→` shortcuts,
// which it stops at `first` too. With `unit="quarter"` (Breakdown) it is the same control for the
// quarter `month` falls in: it steps three months and picks from the year's four quarters.
//
// A screen adds to the picker what belongs to its time: `header` over the months (Budget's switch
// between a month and a year), `footer` under them (what the month is compared with).
//
//   <MonthPicker month={month} onMonthChange={(month) => navigate({ search: … })} />

const COLUMNS = 3;

type GridUnit = "month" | "quarter";

/** The months, or the quarters by their first months, of a year. */
const periodsOf = (year: number | string, unit: GridUnit): Array<Month> =>
  Array.from({ length: unit === "month" ? 12 : 4 }, (_, index) =>
    shiftUnit(monthSchema.parse(`${year}-01`), index, unit),
  );

function MonthPicker({
  month,
  onMonthChange,
  first,
  header,
  footer,
  className,
  unit = "month",
  title: asked = false,
}: {
  /** The month is the screen's title; on a phone it stands beside the screen's name instead. */
  title?: boolean;
  unit?: GridUnit;
  month: Month;
  onMonthChange: (month: Month) => void;
  /** The earliest month to step or jump to; none while unknown. */
  first?: Month | undefined;
  /** Over the months in the picker. */
  header?: React.ReactNode;
  /** Under the months in the picker, after a rule. */
  footer?: React.ReactNode;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const beside = usePhone() && asked;
  const title = asked && !beside;
  const [open, setOpen] = useState(false);
  // Opening the picker puts focus on the chosen month, so arrows start from there.
  const chosen = useRef<HTMLButtonElement>(null);
  const shown = unitStart(month, unit);
  const quarterly = unit === "quarter";
  const name = unitName(shown, unit, locale);

  return (
    <PeriodStepper
      label={quarterly ? m.period_unit_quarter() : m.month_picker_label()}
      previous={{
        label: quarterly ? m.period_previous_quarter() : m.ui_previous_month(),
        disabled: first !== undefined && shown <= unitStart(first, unit),
        onClick: () => onMonthChange(shiftUnit(month, -1, unit)),
        shortcut: shortcuts.previousMonth,
      }}
      next={{
        label: quarterly ? m.period_next_quarter() : m.ui_next_month(),
        onClick: () => onMonthChange(shiftUnit(month, 1, unit)),
        shortcut: shortcuts.nextMonth,
      }}
      title={title}
      className={className}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size={title ? "title" : "sm"}
              aria-label={
                quarterly
                  ? m.quarter_picker_open({ quarter: name })
                  : m.month_picker_open({ month: name })
              }
            />
          }
          className={title ? undefined : "grow max-sm:px-2"}
        >
          {/* Every period of the year sits in the same cell, all but the shown one invisible, so
              the label is as wide as the locale's longest month and the arrows never move. */}
          <span className={cn("grid", title ? "justify-items-start" : "justify-items-center")}>
            {periodsOf(shown.slice(0, 4), unit).map((other) => (
              <span
                key={other}
                aria-hidden={other !== shown || undefined}
                aria-live={other === shown ? "polite" : undefined}
                className={cn("[grid-area:1/1]", other !== shown && "invisible")}
              >
                {/* short beside the name: a phone has room for both only so */}
                {beside && !quarterly
                  ? formatShortMonth(other, locale)
                  : unitName(other, unit, locale)}
              </span>
            ))}
          </span>
          {!title && !beside && (
            <IoChevronDown data-icon="inline-end" className="text-muted-foreground" />
          )}
        </PopoverTrigger>
        <PopoverContent
          align={title ? "start" : "end"}
          initialFocus={chosen}
          className="max-h-(--available-height) w-84 max-w-[calc(100vw-1rem)] gap-3 overflow-y-auto p-3 [&>*]:shrink-0"
        >
          {header}
          <MonthGrid
            unit={unit}
            month={shown}
            first={first}
            chosenRef={chosen}
            onPick={(picked) => {
              onMonthChange(picked);
              setOpen(false);
            }}
          />
          {footer && <PickerFooter>{footer}</PickerFooter>}
        </PopoverContent>
      </Popover>
    </PeriodStepper>
  );
}

// The year a screen shows (Budget's year table), stepped and picked as a month is: the year in the
// period stepper, and a picker of the years from `first` to the one after this one.
function YearPicker({
  year,
  onYearChange,
  first,
  header,
  footer,
  className,
  title: asked = false,
}: {
  /** The year is the screen's title; on a phone it stands beside the screen's name instead. */
  title?: boolean;
  year: number;
  onYearChange: (year: number) => void;
  /** The earliest year to step or jump to; none while unknown. */
  first?: number | undefined;
  /** Over the years in the picker. */
  header?: React.ReactNode;
  /** Under the years in the picker, after a rule. */
  footer?: React.ReactNode;
  className?: string;
}) {
  const beside = usePhone() && asked;
  const title = asked && !beside;
  const [open, setOpen] = useState(false);
  const chosen = useRef<HTMLButtonElement>(null);
  const now = currentYear();
  const start = Math.min(first ?? now - 5, year);
  const years = Array.from({ length: Math.max(now + 1, year) - start + 1 }, (_, i) => start + i);

  return (
    <PeriodStepper
      label={m.plan_year()}
      previous={{
        label: m.month_picker_previous_year(),
        disabled: first !== undefined && year <= first,
        onClick: () => onYearChange(year - 1),
        shortcut: shortcuts.previousMonth,
      }}
      next={{
        label: m.month_picker_next_year(),
        onClick: () => onYearChange(year + 1),
        shortcut: shortcuts.nextMonth,
      }}
      title={title}
      className={className}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size={title ? "title" : "sm"}
              aria-label={m.year_picker_open({ year: String(year) })}
            />
          }
          className={title ? undefined : "grow max-sm:px-2"}
        >
          <span className={cn("tabular-nums", !title && "min-w-14 text-center")} aria-live="polite">
            {year}
          </span>
          {!title && !beside && (
            <IoChevronDown data-icon="inline-end" className="text-muted-foreground" />
          )}
        </PopoverTrigger>
        <PopoverContent
          align={title ? "start" : "end"}
          initialFocus={chosen}
          className="max-h-(--available-height) w-84 max-w-[calc(100vw-1rem)] gap-3 overflow-y-auto p-3 [&>*]:shrink-0"
        >
          {header}
          <ToggleGroup
            aria-label={m.plan_year()}
            spacing={1}
            value={[String(year)]}
            onValueChange={(next) => {
              const picked = years.find((value) => next.includes(String(value)));
              onYearChange(picked ?? year);
              setOpen(false);
            }}
            onKeyDown={rowKeys}
            className="grid w-full grid-cols-3"
          >
            {years.map((value) => (
              <ToggleGroupItem
                key={value}
                value={String(value)}
                ref={value === year ? chosen : undefined}
                aria-current={value === now ? "date" : undefined}
                className={CELL}
              >
                {value}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {footer && <PickerFooter>{footer}</PickerFooter>}
        </PopoverContent>
      </Popover>
    </PeriodStepper>
  );
}

function PickerFooter({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Separator className="-mx-3 w-[calc(100%+--spacing(6))]" />
      {children}
    </>
  );
}

/** A cell of a picker's grid: the current one ringed, the chosen one filled. */
const CELL =
  "w-full text-foreground tabular-nums aria-[current=date]:ring-1 aria-[current=date]:ring-input aria-[current=date]:ring-inset data-pressed:bg-primary data-pressed:text-primary-foreground data-pressed:hover:bg-primary/90";

// Up and down move a whole row of a picker's grid; the group itself moves left and right.
function rowKeys(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
    return;
  }
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
  const index = items.findIndex((item) => item.contains(document.activeElement));
  const next = items[index + (event.key === "ArrowDown" ? COLUMNS : -COLUMNS)];
  if (index === -1 || !next) {
    return;
  }
  event.preventDefault();
  next.focus();
}

// The picker's body: the year it browses starts at the chosen month's year. Arrow keys move
// through the grid (left and right by one, up and down by a row), Enter or Space picks.
function MonthGrid({
  unit,
  month,
  first,
  chosenRef,
  onPick,
}: {
  unit: GridUnit;
  month: Month;
  first: Month | undefined;
  chosenRef: React.Ref<HTMLButtonElement>;
  onPick: (month: Month) => void;
}) {
  const locale = useSelector(localeAtom);
  const today = useCurrentMonth(useMonthStartDay());
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const months = periodsOf(year, unit);
  const quarterly = unit === "quarter";
  const current = unitStart(today, unit);
  // the current quarter is today's month, so the screen reads as "now"
  const pick = (value: Month) => onPick(value === current ? today : value);
  const short = dateFormat(locale, { month: "short" });
  const name = (value: Month) => {
    if (quarterly) {
      return unitTick(value, unit, locale);
    }
    const text = short.format(new Date(year, Number(value.slice(5, 7)) - 1, 1, 12));
    return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={m.month_picker_previous_year()}
          disabled={first !== undefined && year <= Number(first.slice(0, 4))}
          onClick={() => setYear((y) => y - 1)}
        >
          <IoChevronBack />
        </Button>
        <span className="type-title tabular-nums" aria-live="polite">
          {year}
        </span>
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={m.month_picker_next_year()}
          onClick={() => setYear((y) => y + 1)}
        >
          <IoChevronForward />
        </Button>
      </div>
      <ToggleGroup
        aria-label={String(year)}
        spacing={1}
        value={months.includes(month) ? [month] : []}
        onValueChange={(next) => {
          const picked = months.find((value) => next.includes(value));
          // Pressing the chosen month again keeps it and closes the picker.
          pick(picked ?? month);
        }}
        // the quarters are one row, which the group's own left and right cover
        onKeyDown={quarterly ? undefined : rowKeys}
        className={cn("grid w-full", quarterly ? "grid-cols-4" : "grid-cols-3")}
      >
        {months.map((value) => (
          <ToggleGroupItem
            key={value}
            value={value}
            disabled={first !== undefined && value < unitStart(first, unit)}
            ref={value === month ? chosenRef : undefined}
            aria-current={value === current ? "date" : undefined}
            aria-label={unitName(value, unit, locale)}
            className={CELL}
          >
            {name(value)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button variant="secondary" onClick={() => onPick(today)}>
        {quarterly ? m.quarter_picker_this_quarter() : m.month_picker_this_month()}
      </Button>
    </>
  );
}

export { MonthPicker, YearPicker };
