import { IoChevronDown } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useRef, useState } from "react";

import { FilterPill, FilterPillTrigger } from "#/components/filter-pill.tsx";
import { PeriodStepper } from "#/components/period-stepper.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
import { isPreset, rangeDays, stepPeriod } from "@aqmoney/core/lib/period.ts";
import type { DateRange, Period, PeriodPreset } from "@aqmoney/core/lib/period.ts";
import { periodLabel, presetLabel } from "@aqmoney/core/lib/period-label.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The span a screen covers (DESIGN.md, Period control): the span's name ("Past 12 months", "1 Jan –
// 30 Jun 2026") in the period stepper, whose ends step to the span of the same length before and
// after (`stepPeriod`); the label keeps a width, so switching presets never moves the arrows. The
// name opens the screen's presets beside a range calendar: a preset applies at once and closes; on
// the calendar the first press picks the first day and the second the last, which applies. The
// calendar runs from the first date with data to today, Monday first, in the reader's language;
// two months from `lg`, one below. On a phone it opens as a sheet from the bottom, the presets in
// two columns over one month. The screen owns the period (search params, `lib/period.ts`) and says
// what dates a period covers there (`resolve`).
//
//   <PeriodPicker period={period} resolve={resolve} presets={PRESETS} first={first} today={today}
//     onPeriodChange={(period) => navigate({ search: periodToSearch(period, "1y") })} />

const CUSTOM = "custom";

interface PeriodPickerProps {
  period: Period;
  /** The dates a period covers on this screen. */
  resolve: (period: Period) => DateRange;
  /** The presets this screen offers, in the order listed. */
  presets: ReadonlyArray<PeriodPreset>;
  /** The first date with data, the earliest day the calendar offers; null while unknown. */
  first: string | null;
  today: string;
  /** The day the user's months open on, for a step by whole months. */
  startDay?: number | undefined;
  /** `←` and `→` step the period: for the period a screen is about, not a field in a form. */
  hotkeys?: boolean;
  onPeriodChange: (period: Period) => void;
  /** The period is the screen's title. */
  title?: boolean;
  /** Buttons for the step back and on. Without them the title has a caret, so it still reads as a menu. */
  steps?: boolean;
  className?: string;
}

function PeriodPicker({
  period,
  resolve,
  presets,
  first,
  today,
  startDay,
  hotkeys = false,
  onPeriodChange,
  title: asked = false,
  steps = true,
  className,
}: PeriodPickerProps) {
  const locale = useSelector(localeAtom);
  const phone = usePhone();
  const beside = phone && asked;
  const title = asked && !beside;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // Opening puts focus on the chosen preset, or on Custom, so the arrows start there.
  const chosen = useRef<HTMLButtonElement>(null);
  const range = resolve(period);
  const label = periodLabel(period, range, today, locale);

  const step = { presets, resolve, today, first, startDay };
  const before = stepPeriod(period, -1, step);
  const after = stepPeriod(period, 1, step);
  useHotkey(shortcuts.previousMonth, () => before && onPeriodChange(before), {
    ...monthStepOptions,
    enabled: hotkeys && before !== null,
  });
  useHotkey(shortcuts.nextMonth, () => after && onPeriodChange(after), {
    ...monthStepOptions,
    enabled: hotkeys && after !== null,
  });

  const pick = (next: Period) => {
    onPeriodChange(next);
    setOpen(false);
  };
  const face = (
    <>
      {title && !steps ? (
        <>
          <span className="min-w-0 truncate">{label}</span>
          <IoChevronDown className="text-muted-foreground" />
        </>
      ) : title ? (
        // the presets sit unseen in the same cell, so the name is as wide as the longest of them and
        // what follows the title does not move; a phone has no room to spare
        <span className="grid min-w-0 justify-items-start">
          <span className="max-w-full truncate [grid-area:1/1]">{label}</span>
          {presets.map((preset) => (
            <span key={preset} aria-hidden className="invisible [grid-area:1/1] max-sm:hidden">
              {presetLabel(preset, today)}
            </span>
          ))}
        </span>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <IoChevronDown data-icon="inline-end" className="text-muted-foreground" />
        </>
      )}
    </>
  );
  const body = (
    <PeriodPanel
      period={period}
      range={range}
      presets={presets}
      first={first}
      today={today}
      phone={phone}
      chosenRef={chosen}
      onPick={pick}
    />
  );
  const buttonProps = {
    ref: trigger,
    variant: "ghost",
    size: title ? "title" : "sm",
    "aria-label": m.period_picker_open({ period: label }),
    className: title || beside ? "min-w-0" : "min-w-0 grow max-sm:px-2 sm:w-54",
  } as const;

  const opens = {
    "aria-haspopup": "dialog",
    "aria-expanded": open,
    onClick: () => setOpen(true),
  } as const;
  const control = phone ? (
    <>
      {beside && !steps ? (
        // among the filters of a phone's list it is one of them
        <FilterPill active={period !== "all"}>
          <FilterPillTrigger ref={trigger} aria-label={buttonProps["aria-label"]} {...opens}>
            <span className="truncate group-data-active/filter-pill:pr-1.5">{label}</span>
          </FilterPillTrigger>
        </FilterPill>
      ) : (
        <Button {...buttonProps} {...opens}>
          {face}
        </Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          initialFocus={chosen}
          finalFocus={trigger}
          className="max-h-[90dvh] overflow-y-auto pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-2">
            <SheetTitle>{m.period_picker_label()}</SheetTitle>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    </>
  ) : (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button {...buttonProps} />}>{face}</PopoverTrigger>
      <PopoverContent
        align={title ? "start" : "end"}
        initialFocus={chosen}
        aria-label={m.period_picker_label()}
        className="w-auto p-0"
      >
        {body}
      </PopoverContent>
    </Popover>
  );
  if (!steps) {
    return control;
  }

  return (
    <PeriodStepper
      label={m.period_picker_label()}
      previous={{
        label: m.period_previous(),
        disabled: before === null,
        onClick: () => before && onPeriodChange(before),
        shortcut: hotkeys ? shortcuts.previousMonth : undefined,
      }}
      next={{
        label: m.period_next(),
        disabled: after === null,
        onClick: () => after && onPeriodChange(after),
        shortcut: hotkeys ? shortcuts.nextMonth : undefined,
      }}
      title={title}
      className={className}
    >
      {control}
    </PeriodStepper>
  );
}

function PeriodPanel({
  period,
  range,
  presets,
  first,
  today,
  phone,
  chosenRef,
  onPick,
}: Pick<PeriodPickerProps, "period" | "presets" | "first" | "today"> & {
  /** `period` resolved to dates. */
  range: DateRange;
  phone: boolean;
  chosenRef: React.Ref<HTMLButtonElement>;
  onPick: (period: Period) => void;
}) {
  const locale = useSelector(localeAtom);
  const wide = useMediaQuery("(min-width: 1024px)");
  const calendar = useRef<HTMLDivElement>(null);
  // The first day pressed, waiting for the last; the shown period stays until both are picked.
  const [start, setStart] = useState<string | null>(null);
  const days = rangeDays(range);
  const months = wide ? 2 : 1;
  const value = isPreset(period) ? period : CUSTOM;
  const lastMonth = dateOf(today);
  // The months that open: the ones ending with the period's last day.
  const shown = dateOf(days.last);
  const opening = new Date(shown.getFullYear(), shown.getMonth() - (months - 1), 1, 12);

  // Custom moves focus to the calendar's day in the tab order, where the arrows pick days.
  const toCalendar = () =>
    calendar.current?.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')?.focus();

  // The list stands in a column on wide screens: up and down move through it, as left and right do.
  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (phone || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
      return;
    }
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const index = items.findIndex((item) => item.contains(document.activeElement));
    const next = items[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (index === -1 || !next) {
      return;
    }
    event.preventDefault();
    next.focus();
  };

  return (
    <div className={cn("flex", phone ? "flex-col gap-2" : "flex-row")}>
      <ToggleGroup
        aria-label={m.period_presets()}
        spacing={phone ? 2 : 1}
        value={[value]}
        onValueChange={(next) => {
          const picked = presets.find((p) => next.includes(p));
          if (picked !== undefined) {
            onPick(picked);
          }
          // Custom, or the chosen item pressed again: a preset applies again, Custom goes to days
          else if (isPreset(period) && !next.includes(CUSTOM)) {
            onPick(period);
          } else {
            toCalendar();
          }
        }}
        onKeyDown={onListKeyDown}
        className={cn(
          phone
            ? "grid w-full grid-cols-2 px-4 *:justify-start"
            : "min-w-44 flex-col items-stretch self-start p-2 *:justify-start",
        )}
      >
        {presets.map((preset) => (
          <ToggleGroupItem
            key={preset}
            value={preset}
            ref={preset === value ? chosenRef : undefined}
          >
            {presetLabel(preset, today)}
          </ToggleGroupItem>
        ))}
        <ToggleGroupItem value={CUSTOM} ref={value === CUSTOM ? chosenRef : undefined}>
          {m.period_custom()}
        </ToggleGroupItem>
      </ToggleGroup>
      <Separator orientation={phone ? "horizontal" : "vertical"} />
      <div ref={calendar} className="flex flex-col items-center pb-3">
        <Calendar
          mode="range"
          numberOfMonths={months}
          // a day of the next month drawn in this one would show the range twice
          showOutsideDays={false}
          defaultMonth={opening}
          startMonth={first === null ? undefined : dateOf(first)}
          endMonth={lastMonth}
          disabled={[...(first === null ? [] : [{ before: dateOf(first) }]), { after: lastMonth }]}
          selected={
            start === null
              ? { from: dateOf(days.first), to: dateOf(days.last) }
              : { from: dateOf(start), to: undefined }
          }
          onSelect={(_, pressed) => {
            const day = isoDate(pressed);
            if (start === null) {
              return setStart(day);
            }
            setStart(null);
            onPick(start <= day ? { first: start, last: day } : { first: day, last: start });
          }}
          {...calendarOptions(locale)}
        />
        <p aria-live="polite" className="px-4 type-label font-normal text-muted-foreground">
          {start === null
            ? m.period_pick_first()
            : m.period_pick_last({ date: formatDate(start, locale) })}
        </p>
      </div>
    </div>
  );
}

export { PeriodPicker };
