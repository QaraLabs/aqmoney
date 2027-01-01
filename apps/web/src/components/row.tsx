import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";

import { isElement } from "#/lib/dom.ts";

// A list row (DESIGN.md, Row): 60px, a 40px icon, a title over a muted second line, and the
// amount on the right; `density="compact"` is the 40px row with a 28px icon, for the accounts
// sheet and ranked lists. Sidebar rows use a 20px mark and a 36px minimum on desktop. Used for transactions, accounts and movements. Hover is the wash; the
// selected row takes the `selected` fill, a ticked one the brand's tint; a row a linked chart points at (`highlighted`) takes the
// wash too. Both are rounded and run 12px past the text's edges (`list-bleed` on the list). A row that does something renders
// as that element through `render` (a router link, a button), so it is keyboard-reachable with
// the shared focus ring, drawn only for keyboard focus. A pointer press never focuses the row:
// a row clicked into focus would otherwise show the ring at the next key press anywhere (a
// shortcut, even Shift), as browsers then treat its focus as keyboard focus. Navigation stays at
// the call site.
//
//   <Row selected render={<Link to="…" />}>
//     <IconChip color={category.color}><HouseIcon /></IconChip>
//     <RowContent>
//       <RowTitle>Household</RowTitle>
//       <RowDescription>Kaspi Gold · Leroy Merlin</RowDescription>
//     </RowContent>
//     <RowTrailing><Amount … /></RowTrailing>
//   </Row>

interface RowProps extends useRender.ComponentProps<"div"> {
  selected?: boolean;
  /** Picked for an action on several rows at once, in the brand's tint. */
  ticked?: boolean;
  /** Lit from outside, as a chart's hovered mark lights its row in a ranked list. */
  highlighted?: boolean;
  density?: "default" | "compact" | "sidebar";
  /** Kept for its history, not in use: an archived account, a deleted transaction. Its content is faded; hover and selection are not. */
  dimmed?: boolean;
}

// Keeps a pointer press on the row from focusing it; a press on a control inside it is left alone.
function keepFocus(event: React.MouseEvent<HTMLElement>) {
  const target = isElement(event.target) ? event.target : null;
  const focusable = target?.closest("a[href],button,input,select,textarea,[tabindex]");
  if (focusable === event.currentTarget) {
    event.preventDefault();
  }
}

function Row({
  selected = false,
  ticked = false,
  highlighted = false,
  density = "default",
  dimmed = false,
  render,
  className,
  ...props
}: RowProps) {
  const dataAttributes = {
    "data-slot": "row",
    "data-density": density,
    "data-selected": (selected && !ticked) || undefined,
    "data-ticked": ticked || undefined,
    "data-highlighted": highlighted || undefined,
    "data-dimmed": dimmed || undefined,
  };
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        ...dataAttributes,
        className: cn(
          "group/row flex min-h-row w-full min-w-0 items-center gap-4 rounded-xl px-3 py-1 text-left type-body text-foreground outline-none",
          density !== "default" && "min-h-row-compact gap-3",
          density === "sidebar" && "lg:min-h-9 lg:gap-2.5 lg:pointer-coarse:min-h-11",
          // Only an interactive row reacts to the pointer. The wash is lighter than the
          // selected fill, so hover never reads as more selected than the selection.
          "[&:is(a,button)]:cursor-pointer [&:is(a,button)]:transition-colors [&:is(a,button)]:duration-100 [&:is(a,button)]:hover:bg-accent",
          "data-highlighted:bg-accent data-selected:bg-selected data-selected:hover:bg-selected",
          "data-ticked:bg-brand/15 data-ticked:hover:bg-brand/20",
          "data-dimmed:*:opacity-60",
          className,
        ),
        onMouseDown: keepFocus,
      },
      props,
    ),
  });
}

function RowContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-content"
      className={cn("flex min-w-0 flex-1 flex-col", className)}
      {...props}
    />
  );
}

function RowTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-title"
      className={cn(
        "truncate type-body text-foreground lg:group-data-[density=sidebar]/row:text-sm",
        className,
      )}
      {...props}
    />
  );
}

function RowDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-description"
      className={cn(
        "truncate type-label font-normal text-muted-foreground glass:max-sm:text-[0.9375rem]/5",
        className,
      )}
      {...props}
    />
  );
}

// The right edge, right-aligned: an amount, or an amount over a second figure (the other side of
// a cross-currency transfer as a `muted` label-size Amount).
function RowTrailing({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-trailing"
      className={cn("flex shrink-0 flex-col items-end text-right", className)}
      {...props}
    />
  );
}

export { Row, RowContent, RowTitle, RowDescription, RowTrailing };
export type { RowProps };
