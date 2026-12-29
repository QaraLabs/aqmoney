import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { IoChevronDown, IoChevronForward } from "react-icons/io5";
import { cn } from "cn";

import { Card, CardContent } from "#/components/ui/card.tsx";

// A headline figure (DESIGN.md, Stat): a label, the value in the headline style, and an optional
// line or delta under it. A screen's own figures (the Overview's month) stand in a row of
// `StatCards` and each open what they are made of; the figures beside a chart are `StatRows`.
//
//   <StatCards>
//     <StatCard>
//       <StatLabel>Expenses</StatLabel>
//       <StatValue>…</StatValue>
//       <StatAction opens="page" aria-label="Expenses by category" render={<Link … />} />
//     </StatCard>
//   </StatCards>

function Stat({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="stat" className={cn("flex min-w-0 flex-col gap-1.5", className)} {...props} />
  );
}

function StatLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-label"
      className={cn("truncate type-body text-muted-foreground", className)}
      {...props}
    />
  );
}

function StatValue({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-value"
      className={cn("flex flex-wrap items-center gap-2 type-headline text-foreground", className)}
      {...props}
    />
  );
}

// The line under the value: a comparison in words, or a DeltaPill.
function StatDetail({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-detail"
      className={cn("type-label font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

// The figures beside a chart (DESIGN.md, Stat): one per line, the name on the left and the amount on
// the right, all of one size. A swatch in the label makes the line the legend of the chart.
function StatRows({ className, ...props }: React.ComponentProps<"dl">) {
  return <dl data-slot="stat-rows" className={cn("flex flex-col gap-3", className)} {...props} />;
}

function StatRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-row"
      className={cn("flex min-w-0 items-center justify-between gap-4", className)}
      {...props}
    />
  );
}

function StatRowLabel({ className, ...props }: React.ComponentProps<"dt">) {
  return (
    <dt
      data-slot="stat-row-label"
      className={cn("flex min-w-0 items-center gap-2 type-body text-muted-foreground", className)}
      {...props}
    />
  );
}

function StatRowValue({ className, ...props }: React.ComponentProps<"dd">) {
  return (
    <dd
      data-slot="stat-row-value"
      className={cn("shrink-0 type-body tabular-nums", className)}
      {...props}
    />
  );
}

// A row of a screen's figures, each as wide as it is and 48px from the next; where the row is narrow
// they stand one per line, the label on the left and the figure on the right.
function StatCards({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="stat-cards" className={cn("@container/stats", className)} {...props}>
      <div className="flex flex-col gap-5 @2xl/stats:flex-row @2xl/stats:flex-wrap @2xl/stats:gap-x-12">
        {children}
      </div>
    </div>
  );
}

/** One of them. With a `StatAction` in it, all of it is that action, its caret showing on hover. */
function StatCard({ className, children, ...props }: React.ComponentProps<typeof Card>) {
  return (
    <Card data-slot="stat-card" className={cn("group/stat-card relative", className)} {...props}>
      <CardContent className="flex-1">
        <Stat className="h-full @max-2xl/stats:flex-row @max-2xl/stats:flex-wrap @max-2xl/stats:items-center @max-2xl/stats:justify-between @max-2xl/stats:*:data-[slot=stat-detail]:basis-full">
          {children}
        </Stat>
      </CardContent>
    </Card>
  );
}

// What a stat card opens, over the whole card: a screen (`opens="page"`, as a link) or the figure's
// arithmetic (`opens="detail"`, as a popover's trigger). The figure is text under it, so the action
// is named by what it does. Last in the card, so it lies over the rest.
function StatAction({
  opens,
  render,
  className,
  ...props
}: useRender.ComponentProps<"button"> & { opens: "page" | "detail"; "aria-label": string }) {
  const Caret = opens === "page" ? IoChevronForward : IoChevronDown;
  const dataAttributes = { "data-slot": "stat-action", "data-opens": opens };
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        ...dataAttributes,
        className: cn(
          "group/stat-action absolute -inset-x-3 -inset-y-2 cursor-pointer rounded-lg text-muted-foreground transition-colors duration-100 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          className,
        ),
        children: (
          <Caret
            aria-hidden
            className="absolute top-2.5 right-2 size-4 opacity-0 transition-opacity duration-100 group-hover/stat-action:opacity-100 group-focus-visible/stat-action:opacity-100"
          />
        ),
      },
      props,
    ),
  });
}

export {
  Stat,
  StatLabel,
  StatValue,
  StatDetail,
  StatRows,
  StatRow,
  StatRowLabel,
  StatRowValue,
  StatCards,
  StatCard,
  StatAction,
};
