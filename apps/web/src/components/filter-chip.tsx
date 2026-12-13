import { XIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { m } from "#/shared/i18n/messages.js";

// A removable filter above a list (DESIGN.md, Chip filter): a pill on the raised surface, one
// control tall (`h-control`) like the controls beside it. A leading 32px icon chip (a category's)
// sits 4px in, as the remove button does at the end.
// A chip for one value of a field leads with the field's name, in a darker segment that fills the
// pill's start, as GitLab's filter tokens do: "Category | Food › Groceries ×".
// Removing it is the caller's navigation.
//
//   <FilterChip>
//     <FilterChipKey>Account</FilterChipKey>
//     <FilterChipLabel>Kaspi Gold</FilterChipLabel>
//     <FilterChipRemove onClick={() => navigate({ search: … })} />
//   </FilterChip>

// `size="sm"` is a chip of the filters row under a screen's controls, a step shorter than they are.
function FilterChip({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"span"> & { size?: "default" | "sm" }) {
  return (
    <span
      data-slot="filter-chip"
      data-size={size}
      className={cn(
        "inline-flex h-control max-w-full min-w-0 items-center gap-1 rounded-4xl bg-muted px-4 type-label text-foreground has-data-[slot=filter-chip-remove]:pr-1 has-[>[data-slot=icon-chip]:first-child]:pl-1 has-[>button:first-child]:pl-1 has-[>[data-slot=filter-chip-key]:first-child]:pl-0 has-[>button>[data-slot=filter-chip-key]]:pl-0 data-[size=sm]:h-8 data-[size=sm]:px-3 data-[size=sm]:has-data-[slot=filter-chip-remove]:pr-0.5 data-[size=sm]:has-[>button:first-child]:pl-1 data-[size=sm]:has-[>[data-slot=filter-chip-key]:first-child]:pl-0 data-[size=sm]:has-[>button>[data-slot=filter-chip-key]]:pl-0",
        className,
      )}
      {...props}
    />
  );
}

function FilterChipKey({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="filter-chip-key"
      className={cn(
        "mr-1 inline-flex h-full shrink-0 items-center rounded-l-4xl bg-foreground/8 pr-2.5 pl-4 text-muted-foreground in-data-[size=sm]:pl-3",
        className,
      )}
      {...props}
    />
  );
}

function FilterChipLabel({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="filter-chip-label" className={cn("truncate", className)} {...props} />;
}

// The chip's body as a button, for a chip that opens what it stands for (a category picker that
// swaps it). It holds the leading icon chip and the label; the remove button stays beside it.
function FilterChipTrigger({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="filter-chip-trigger"
      className={cn(
        "inline-flex h-8 min-w-0 items-center gap-1 rounded-4xl pr-1 pl-3 outline-none has-[>[data-slot=filter-chip-key]]:h-full has-[>[data-slot=filter-chip-key]]:pl-0 has-[>[data-slot=icon-chip]:first-child]:pl-0 in-data-[size=sm]:h-full hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-foreground/5",
        className,
      )}
      {...props}
    />
  );
}

// A round ghost button at the chip's end, named for screen readers. Pass an `aria-label` that
// names the filter when several chips sit together.
function FilterChipRemove({
  "aria-label": ariaLabel,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "variant" | "size">) {
  return (
    <Button
      data-slot="filter-chip-remove"
      variant="ghost"
      size="icon-xs"
      aria-label={ariaLabel ?? m.filter_remove()}
      {...props}
    >
      <XIcon />
    </Button>
  );
}

export { FilterChip, FilterChipKey, FilterChipLabel, FilterChipRemove, FilterChipTrigger };
