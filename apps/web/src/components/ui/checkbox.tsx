import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "cn";
import { IoCheckmark, IoRemove } from "react-icons/io5";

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
        <IoCheckmark />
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
      {state === "on" ? <IoCheckmark /> : state === "mixed" ? <IoRemove /> : null}
    </span>
  );
}

// A checkbox laid over a list row's icon chip, the same disc: nothing of it shows until the pointer
// or the keyboard is on it, when a hollow disc says it can be ticked. Ticked, it covers the chip.
// The row hides the chip's glyph while the hollow disc is on it (transaction-list.tsx).
function ChipCheckbox({ className, ...props }: Omit<CheckboxPrimitive.Root.Props, "children">) {
  return (
    <CheckboxPrimitive.Root
      data-slot="chip-checkbox"
      className={cn(
        "group/tick flex size-chip shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-checked:bg-brand",
        className,
      )}
      {...props}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-surface opacity-0 group-hover/tick:opacity-100 group-focus-visible/tick:opacity-100 group-data-checked/tick:bg-brand-foreground group-data-checked/tick:text-brand group-data-checked/tick:opacity-100 [&_path]:stroke-[56px] [&_svg]:size-4">
        <CheckboxPrimitive.Indicator>
          <IoCheckmark />
        </CheckboxPrimitive.Indicator>
      </span>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox, CheckboxMark, ChipCheckbox };
