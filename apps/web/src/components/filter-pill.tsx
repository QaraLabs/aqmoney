import { IoChevronDown, IoClose } from "react-icons/io5";
import { cn } from "cn";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

// A filter of a screen (DESIGN.md, Filter bar), always in its place in the row under the header.
// Off it is outlined and says what it filters by; on (`active`) it is filled, says the value picked
// and can be taken off with ×. The trigger is the same element in both states, so a menu opened from it stays
// open while its first value is ticked.
//
//   <FilterPill>
//     <FilterPillTrigger>Category</FilterPillTrigger>
//   </FilterPill>
//   <FilterPill active>
//     <FilterPillTrigger><AccountGlyph … /><FilterPillLabel>Kaspi Gold</FilterPillLabel></FilterPillTrigger>
//     <FilterPillRemove aria-label="Remove Kaspi Gold" />
//   </FilterPill>

function FilterPill({
  className,
  active = false,
  ...props
}: React.ComponentProps<"span"> & { active?: boolean }) {
  return (
    <span
      data-slot="filter-pill"
      data-active={active || undefined}
      className={cn(
        "group/filter-pill inline-flex h-8 max-w-full min-w-0 items-center rounded-4xl border border-input type-label text-muted-foreground transition-colors data-active:border-transparent data-active:bg-selected data-active:text-foreground glass:h-8.5 glass:border-transparent glass:bg-surface-raised glass:text-[0.9375rem]/5 glass:text-foreground glass:data-active:bg-primary glass:data-active:text-primary-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** The pill's body. `menu={false}` is for a switch, which a press turns on without opening a menu. */
function FilterPillTrigger({
  className,
  children,
  menu = true,
  ...props
}: React.ComponentProps<"button"> & { menu?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-full min-w-0 items-center gap-1.5 rounded-4xl px-3 whitespace-nowrap outline-none not-group-data-active/filter-pill:hover:text-foreground hover:bg-accent data-popup-open:bg-accent not-group-data-active/filter-pill:data-popup-open:text-foreground group-data-active/filter-pill:pr-1.5 group-data-active/filter-pill:pl-2.5",
        menu && "pr-2",
        className,
      )}
      {...props}
      // last, over the slot of a menu trigger that renders it
      data-slot="filter-pill-trigger"
    >
      {children}
      {menu && (
        <IoChevronDown
          aria-hidden
          className="size-3.5 shrink-0 group-data-active/filter-pill:hidden"
        />
      )}
    </button>
  );
}

function FilterPillLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="filter-pill-label"
      className={cn("max-w-64 truncate max-sm:max-w-44", className)}
      {...props}
    />
  );
}

/** Takes the filter off. Pass an `aria-label` that names it when several stand together. */
function FilterPillRemove({
  className,
  "aria-label": ariaLabel,
  ...props
}: Omit<React.ComponentProps<"button">, "children">) {
  return (
    <button
      type="button"
      data-slot="filter-pill-remove"
      aria-label={ariaLabel ?? m.filter_remove()}
      className={cn(
        "flex h-full w-8 shrink-0 items-center justify-center rounded-4xl text-muted-foreground outline-none hover:bg-accent hover:text-foreground glass:text-inherit glass:hover:text-inherit",
        className,
      )}
      {...props}
    >
      <IoClose className="size-4" />
    </button>
  );
}

export { FilterPill, FilterPillLabel, FilterPillRemove, FilterPillTrigger };
