import { cn } from "cn";
import { createContext, use } from "react";
import { createPortal } from "react-dom";

// A screen (DESIGN.md, Layout): one soft panel on the app's ground, and in it one column of content
// that owns the screen's scrolling and its edges. The title, every row of controls, every section
// and every row's text start on the same left edge and end on the same right one; nothing inside
// adds a horizontal padding of its own. The column is centred and as wide on every screen, so moving
// between them moves nothing, and a line reads at once from its name to its amount. Sections are set apart by space alone.
// In the glass look there is no panel: cards stand on the window's own ground, and the header stays, what scrolls
// under it fading out before it reaches the glass there. On a phone the page runs to the screen's sides.
//
//   <Page>
//     <PageHeader>
//       <PageHeaderTitle>…period…</PageHeaderTitle>
//       <PageHeaderControls>…Filter…</PageHeaderControls>
//       <PageHeaderActions>…New…</PageHeaderActions>
//     </PageHeader>
//     <PageToolbar>…filters…</PageToolbar>
//     <Card>…</Card>
//   </Page>
//
// A page whose list scrolls by itself (Transactions) passes `scroll={false}` and puts `page-bleed`
// on the list. The page is the containing block of anything positioned inside it, so an absolutely
// placed element without a positioned ancestor (a screen-reader-only label) scrolls and clips with
// the page instead of stretching the document.

const widths = {
  /** Every screen: a chart has room, and a row's name and amount still read as one line. */
  default: "[--page-width:60rem]",
  /** A table, which uses all there is. */
  full: "[--page-width:100cqw]",
};

function Page({
  className,
  scroll = true,
  width = "default",
  ...props
}: React.ComponentProps<"div"> & { scroll?: boolean; width?: keyof typeof widths }) {
  return (
    <div
      data-slot="page-panel"
      className="@container/page flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface sm:rounded-panel glass:rounded-none glass:bg-transparent"
    >
      <div
        data-slot="page"
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 flex-col gap-10 px-(--page-gutter) [--page-gutter:max(--spacing(4),calc((100cqw_-_var(--page-width))/2))] max-sm:gap-8 @2xl/page:[--page-gutter:max(--spacing(10),calc((100cqw_-_var(--page-width))/2))]",
          widths[width],
          scroll ? "overflow-y-auto pb-16 *:shrink-0 max-sm:pb-dock-end" : "overflow-hidden",
          className,
        )}
        {...props}
      />
    </div>
  );
}

// A second panel beside the page, on the right: an open transaction, a form. It is rendered where
// it belongs in the page and drawn in the shell's slot after the page's panel.
const PaneSlot = createContext<HTMLElement | null>(null);

function Pane({ className, ...props }: React.ComponentProps<"div">) {
  const slot = use(PaneSlot);
  if (!slot) {
    return null;
  }
  return createPortal(
    <div
      data-slot="pane"
      className={cn(
        "flex min-h-0 w-pane shrink-0 flex-col overflow-hidden rounded-panel bg-surface glass:my-2 glass:mr-2 glass:sheet-ground glass:material glass:material-thick",
        className,
      )}
      {...props}
    />,
    slot,
  );
}

/**
 * A header that stays in the glass look, with what scrolls under it fading into the page. On a phone its title is in
 * the middle, whatever is on either side.
 */
const stayingHeader = cn(
  "glass:sticky glass:top-0 glass:z-20 glass:-mx-(--page-gutter) glass:-mb-6 glass:px-(--page-gutter) glass:py-3",
  "glass:before:pointer-events-none glass:before:absolute glass:before:inset-x-0 glass:before:top-0 glass:before:-bottom-3 glass:before:-z-1 glass:before:bg-[linear-gradient(var(--background)_45%,color-mix(in_srgb,var(--background)_88%,transparent)_70%,transparent)]",
  // a wide screen's title is as tall as the header
  "glass:sm:before:bg-[linear-gradient(var(--background)_70%,transparent)]",
  "max-sm:grid max-sm:min-h-14 max-sm:grid-cols-[1fr_auto_1fr] max-sm:gap-x-2 glass:max-sm:py-1.5",
);

// The top of a screen: the title, right after it what narrows the screen (Filter, search), and its
// actions (New) at the row's end. The row is one control tall on every screen, so the title and the
// controls are at the same y wherever you go; what does not fit wraps under it.
function PageHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="page-header"
      className={cn(
        "-mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 pt-10",
        stayingHeader,
        className,
      )}
      {...props}
    />
  );
}

function PageHeaderTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return (
    <h1
      data-slot="page-header-title"
      className={cn(
        "flex min-h-control min-w-0 items-center type-page text-foreground max-sm:col-start-2 max-sm:type-title",
        className,
      )}
      {...props}
    />
  );
}

// Controls that change what the screen shows, beside its title, as they and the period say together
// what is on it.
function PageHeaderControls({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-controls"
      className={cn(
        "-ml-2 flex min-w-0 items-center max-sm:col-start-3 max-sm:justify-self-end glass:sm:ml-0",
        className,
      )}
      {...props}
    />
  );
}

// Actions (New) stay on the title's row, at its end, at every width.
function PageHeaderActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-actions"
      className={cn(
        "ml-auto flex shrink-0 items-center gap-2 empty:hidden max-sm:col-start-3 max-sm:gap-0 max-sm:rounded-full max-sm:material",
        className,
      )}
      {...props}
    />
  );
}

// A row of controls under the header (filters that are on, view switches), not there while it is
// empty. It wraps; a
// row that should scroll sideways on a phone instead is a `ScrollRow`.
function PageToolbar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-toolbar"
      className={cn("-mb-4 flex min-w-0 flex-wrap items-center gap-2 empty:hidden", className)}
      {...props}
    />
  );
}

export {
  Page,
  Pane,
  PaneSlot,
  PageHeader,
  PageHeaderTitle,
  PageHeaderControls,
  PageHeaderActions,
  PageToolbar,
  stayingHeader,
};
