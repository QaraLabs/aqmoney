import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useShortcutCaps, type Shortcut } from "#/lib/shortcuts.ts";

// The frame every period control shares (DESIGN.md, Period control): an outlined pill, one control
// tall, with the step back and the step on at its ends and, between them, the trigger that names
// the period and opens its picker. The month, the year and a span of days all sit in it, so the
// time a screen covers looks and steps the same on every screen. The picker in the middle is the
// caller's: `MonthPicker`, `YearPicker` and `PeriodPicker` are the three there are.

interface Step {
  label: string;
  /** Nothing lies that way. */
  disabled?: boolean;
  onClick: () => void;
  /** The key that makes the same step, named in the tooltip. The caller binds it. */
  shortcut?: Shortcut | undefined;
}

function PeriodStepper({
  label,
  previous,
  next,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "aria-label"> & {
  /** What the group steps through: "Month", "Period". */
  label: string;
  previous: Step;
  next: Step;
}) {
  return (
    <div
      data-slot="period-stepper"
      role="group"
      aria-label={label}
      className={cn(
        "flex h-control shrink-0 items-center rounded-4xl border border-input p-px",
        className,
      )}
      {...props}
    >
      <StepButton step={previous}>
        <CaretLeftIcon />
      </StepButton>
      {children}
      <StepButton step={next}>
        <CaretRightIcon />
      </StepButton>
    </div>
  );
}

function StepButton({ step, children }: { step: Step; children: React.ReactNode }) {
  const caps = useShortcutCaps();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="quiet"
            size="icon-sm"
            aria-label={step.label}
            disabled={step.disabled}
            onClick={step.onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {step.label}
        {step.shortcut && <ShortcutKeys keys={caps(step.shortcut)} />}
      </TooltipContent>
    </Tooltip>
  );
}

export { PeriodStepper };
