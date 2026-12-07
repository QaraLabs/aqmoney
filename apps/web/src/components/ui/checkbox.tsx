import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "cn";
import { CheckIcon, MinusIcon } from "@phosphor-icons/react";

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-5 shrink-0 items-center justify-center rounded-md border border-input transition-shadow outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-brand data-checked:border-brand data-checked:bg-brand data-checked:text-brand-foreground group-has-[:focus-visible]/field-label:data-checked:border-brand",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

// The checkbox's box alone, for a row that is itself the control (a menu's checkbox item): the row
// carries the role and the state, so the box is hidden from assistive tech. `mixed` is a parent
// with only some of its children ticked.
function CheckboxMark({
  state,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & { state: "on" | "off" | "mixed" }) {
  return (
    <span
      data-slot="checkbox-mark"
      data-state={state}
      aria-hidden
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-md border border-input not-data-[state=off]:border-brand not-data-[state=off]:bg-brand not-data-[state=off]:text-brand-foreground [&>svg]:size-3.5",
        className,
      )}
      {...props}
    >
      {state === "on" ? <CheckIcon /> : state === "mixed" ? <MinusIcon /> : null}
    </span>
  );
}

export { Checkbox, CheckboxMark };
