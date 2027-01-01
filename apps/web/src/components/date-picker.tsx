import { IoCalendarClear } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";

// A date field (shadcn's date picker composition): an outlined button with the date written out,
// opening a calendar in the reader's language with the week starting on Monday. Picking a day
// closes it. `variant="filled"` is the field on the raised fill, in a stack of rows without labels
// over them; children follow the date at the field's end, muted (the transaction editor's time).
// `action` is a small button inside the field's end that sets a date in one press (the editor's
// Yesterday): a button cannot hold a button, so it lies over the field, which keeps its width free.
// `variant="row"` is a line of a phone's form: its name on the left, the date in the system's way on the right, a pill
// that opens the calendar, with the action as another before it.
//
//   <DatePicker id="date" value={date} onValueChange={setDate} />

function DatePicker({
  id,
  value,
  placeholder,
  label,
  onValueChange,
  variant = "outline",
  action,
  children,
}: {
  id?: string;
  /** Undefined for a row that has no date: the field then reads `placeholder`. */
  value: Date | undefined;
  placeholder?: string;
  /** What a `row` is called. */
  label?: string;
  onValueChange: (date: Date) => void;
  variant?: "outline" | "filled" | "row";
  action?: { label: string; onClick: () => void };
  children?: React.ReactNode;
}) {
  const locale = useSelector(localeAtom);
  const [open, setOpen] = useState(false);
  const calendar = (
    <PopoverContent align={variant === "row" ? "end" : "start"} className="w-auto p-0">
      <Calendar
        mode="single"
        required
        selected={value}
        defaultMonth={value}
        onSelect={(date) => {
          onValueChange(date);
          setOpen(false);
        }}
        {...calendarOptions(locale)}
      />
    </PopoverContent>
  );
  const said = value ? formatDate(isoDate(value), locale) : placeholder;
  if (variant === "row") {
    return (
      <div className="flex h-11 items-center gap-2 pr-2 pl-4 type-body">
        <span className="mr-auto truncate">{label}</span>
        {action && (
          <Button type="button" variant="secondary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button id={id} variant="secondary" size="sm" />}>
            {said}
          </PopoverTrigger>
          {calendar}
        </Popover>
      </div>
    );
  }
  return (
    <div className="relative">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              variant={variant === "filled" ? "secondary" : variant}
              className="w-full min-w-0 justify-start font-normal"
            />
          }
        >
          <IoCalendarClear data-icon="inline-start" className="text-muted-foreground" />
          <span className="truncate">{said}</span>
          {children && (
            <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">{children}</span>
          )}
          {action && (
            <span aria-hidden className="invisible shrink-0 px-2.5 text-xs font-medium">
              {action.label}
            </span>
          )}
        </PopoverTrigger>
        {calendar}
      </Popover>
      {action && (
        <Button
          type="button"
          variant="quiet"
          size="xs"
          className="absolute inset-y-0 right-1.5 my-auto"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}

export { DatePicker };
