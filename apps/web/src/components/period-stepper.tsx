import { IoChevronBack, IoChevronForward } from "react-icons/io5";
import { cn } from "cn";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useShortcutCaps } from "#/lib/shortcuts.ts";
import type { Shortcut } from "#/lib/shortcuts.ts";

// The frame every period control shares (DESIGN.md, Period control): one control tall and quiet, with
// the step back and the step on at its ends and, between them, the trigger that names the period and
// opens its picker. Where the period is what the screen is about it is the screen's title
// (`title`): the name in the title's style, then both steps. The month, the year and a span of days all sit in it, so the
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
  title = false,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "aria-label" | "title"> & {
  /** What the group steps through: "Month", "Period". */
  label: string;
  previous: Step;
  next: Step;
  /** It stands as the screen's title. */
  title?: boolean;
}) {
  // On a phone a period with nowhere to step (all time) stands alone, for the room; elsewhere the
  // steps keep their place, disabled, so nothing after them moves.
  const stuck = previous.disabled && next.disabled ? "max-sm:hidden" : undefined;
  const back = (
    <StepButton step={previous} className={stuck}>
      <IoChevronBack />
    </StepButton>
  );
  return (
    <div
      data-slot="period-stepper"
      role="group"
      aria-label={label}
      className={cn("flex h-control min-w-0 shrink-0 items-center", className)}
      {...props}
    >
      {!title && back}
      {children}
      <span
        className={cn("flex", title && "glass:sm:ml-2 glass:sm:rounded-full glass:sm:material")}
      >
        {title && back}
        <StepButton step={next} className={stuck}>
          <IoChevronForward />
        </StepButton>
      </span>
    </div>
  );
}

function StepButton({
  step,
  className,
  children,
}: {
  step: Step;
  className?: string | undefined;
  children: React.ReactNode;
}) {
  const caps = useShortcutCaps();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="quiet"
            size="icon-sm"
            className={className}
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
