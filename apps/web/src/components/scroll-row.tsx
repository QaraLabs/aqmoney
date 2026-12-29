import { cn } from "cn";
import { useEffect, useRef } from "react";

// A row of controls that scrolls sideways instead of wrapping into ragged lines (DESIGN.md,
// Phones): view switches, a chart's legend. By default it wraps from `sm` up and scrolls only on a
// phone; `wrap={false}` keeps it one line at every width, so a legend never changes the height of
// what sits under it.
//
// While it scrolls, the first control sits on the content edge; the row bleeds to the edge of what
// holds it (on a phone a card's padding or the page's gutter, from `sm` the 4px a focus ring needs),
// so controls scroll out at that edge and the next one peeks in. An end with more beyond it fades.
// It draws no scrollbar: a trackpad's sideways swipe scrolls it, as does Shift with a mouse wheel,
// a mouse can drag it, and Tab scrolls the focused control into view. On a phone it snaps to a
// control's start. 4px above and below keep a focused control's ring inside the scroller.
//
// It never takes a gesture it cannot use (DESIGN.md, Navigation and history): a vertical wheel or
// swipe over it scrolls the page, and a sideways swipe that starts at the end it is moving towards
// passes on to the browser, where it is Back or Forward.
//
//   <ScrollRow aria-label="View">
//     <SegmentedControl …/>
//     <SegmentedControl …/>
//   </ScrollRow>

function ScrollRow({
  className,
  wrap = true,
  ...props
}: React.ComponentProps<"div"> & {
  /** Wrap from `sm` up (the default), or stay one scrolling line at every width. */
  wrap?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    return row ? scrollable(row) : undefined;
  }, []);
  return (
    <div
      ref={ref}
      data-slot="scroll-row"
      data-hscroll=""
      className={cn(
        "flex min-w-0 items-center gap-2",
        "[--bleed:--spacing(1)] max-sm:[--bleed:var(--page-gutter,0px)]",
        "[--fade-end:var(--bleed)] [--fade-start:var(--bleed)] data-more-end:[--fade-end:max(var(--bleed),--spacing(6))] data-more-start:[--fade-start:max(var(--bleed),--spacing(6))]",
        wrap
          ? [
              "sm:flex-wrap",
              "max-sm:-mx-(--bleed) max-sm:-my-1 max-sm:overflow-x-auto max-sm:px-(--bleed) max-sm:py-1 max-sm:[scrollbar-width:none] max-sm:*:shrink-0 max-sm:[&::-webkit-scrollbar]:hidden",
              "max-sm:[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
            ]
          : [
              "-mx-(--bleed) -my-1 overflow-x-auto px-(--bleed) py-1 [scrollbar-width:none] *:shrink-0 [&::-webkit-scrollbar]:hidden",
              "[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
            ],
        "max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-(--bleed) max-sm:*:snap-start",
        className,
      )}
      {...props}
    />
  );
}

const swallow = (click: MouseEvent) => {
  click.preventDefault();
  click.stopPropagation();
};

/**
 * Marks which ends have more beyond them (`data-more-start`, `data-more-end`) and lets a mouse drag
 * the row. A drag that moved swallows the click it ends in, so it never toggles the control it
 * started on. Returns the cleanup.
 */
function scrollable(row: HTMLDivElement): () => void {
  const mark = () => {
    const max = row.scrollWidth - row.clientWidth;
    row.toggleAttribute("data-more-start", row.scrollLeft > 1);
    row.toggleAttribute("data-more-end", max > 1 && row.scrollLeft < max - 1);
  };
  const sizes = new ResizeObserver(mark);
  const observe = () => {
    sizes.disconnect();
    sizes.observe(row);
    for (const child of row.children) {
      sizes.observe(child);
    }
  };
  const children = new MutationObserver(observe);
  children.observe(row, { childList: true });
  observe();

  let drag: { pointer: number; x: number; left: number; moved: boolean } | null = null;
  const down = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || event.button !== 0) {
      return;
    }
    if (row.scrollWidth <= row.clientWidth) {
      return;
    }
    drag = { pointer: event.pointerId, x: event.clientX, left: row.scrollLeft, moved: false };
  };
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) {
      return;
    }
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 4) {
      return;
    }
    if (!drag.moved) {
      drag.moved = true;
      row.setPointerCapture(event.pointerId);
    }
    row.scrollLeft = drag.left - dx;
  };
  const up = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) {
      return;
    }
    if (drag.moved) {
      row.releasePointerCapture(event.pointerId);
      row.addEventListener("click", swallow, { capture: true, once: true });
      // a click that never comes must not swallow the next real one
      setTimeout(() => row.removeEventListener("click", swallow, { capture: true }));
    }
    drag = null;
  };

  row.addEventListener("scroll", mark, { passive: true });
  row.addEventListener("pointerdown", down);
  row.addEventListener("pointermove", move);
  row.addEventListener("pointerup", up);
  row.addEventListener("pointercancel", up);
  return () => {
    sizes.disconnect();
    children.disconnect();
    row.removeEventListener("scroll", mark);
    row.removeEventListener("pointerdown", down);
    row.removeEventListener("pointermove", move);
    row.removeEventListener("pointerup", up);
    row.removeEventListener("pointercancel", up);
  };
}

export { ScrollRow };
