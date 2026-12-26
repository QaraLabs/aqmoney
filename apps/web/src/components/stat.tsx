import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { Card, CardContent } from "#/components/ui/card.tsx";

// A headline figure (DESIGN.md, Stat): a label, the value in the headline style, and an optional
// line or delta under it. Stats that share one surface sit in a `StatGroup` inside one Card,
// separated by spacing. A screen's own headline figures (the Overview's month) each open what
// they are made of.
//
//   <StatGroup>
//     <Stat>
//       <StatLabel>Income</StatLabel>
//       <StatValue><Amount tone="income" size="title" … /></StatValue>
//       <StatDetail>4% more than October</StatDetail>
//     </Stat>
//   </StatGroup>
//
//   <StatCards>
//     <StatCard>
//       <StatLabel>Expenses</StatLabel>
//       <StatValue>…</StatValue>
//       <StatAction opens="page" aria-label="Expenses by category" render={<Link … />} />
//     </StatCard>
//   </StatCards>

// On a phone the stats sit two to a row (`grid`), where one column would stack four stats into a
// tall strip; a group of three would leave the third alone on its row, so it takes `rows`: one
// line per stat, the label on the left and the figure on the right. From `sm` columns are 48px apart,
// as the page's own columns are.
function StatGroup({
  className,
  layout = "grid",
  ...props
}: React.ComponentProps<"div"> & { layout?: "grid" | "rows" }) {
  return (
    <div
      data-slot="stat-group"
      data-layout={layout}
      className={cn(
        "group/stat-group grid grid-cols-2 gap-x-4 gap-y-6 data-[layout=rows]:max-sm:grid-cols-1 data-[layout=rows]:max-sm:gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:gap-x-12 sm:gap-y-8",
        className,
      )}
      {...props}
    />
  );
}

function Stat({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat"
      className={cn(
        "flex min-w-0 flex-col gap-1.5 group-data-[layout=rows]/stat-group:max-sm:flex-row group-data-[layout=rows]/stat-group:max-sm:items-baseline group-data-[layout=rows]/stat-group:max-sm:justify-between group-data-[layout=rows]/stat-group:max-sm:gap-4",
        className,
      )}
      {...props}
    />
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

// The smaller figures a value breaks into: one per line, the name on the left and the figure on
// the right, so the figures share an edge. It sits at the foot of a stat that fills its card, so
// the facts of cards in one row line up whatever stands over them.
function StatFacts({ className, ...props }: React.ComponentProps<"dl">) {
  return (
    <dl
      data-slot="stat-facts"
      className={cn(
        "mt-auto flex flex-col gap-1 pt-2.5 type-label font-normal text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function StatFact({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-fact"
      className={cn("flex items-baseline justify-between gap-4", className)}
      {...props}
    />
  );
}

function StatFactLabel({ className, ...props }: React.ComponentProps<"dt">) {
  return (
    <dt data-slot="stat-fact-label" className={cn("min-w-0 truncate", className)} {...props} />
  );
}

function StatFactValue({ className, ...props }: React.ComponentProps<"dd">) {
  return <dd data-slot="stat-fact-value" className={cn("shrink-0", className)} {...props} />;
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
  const Caret = opens === "page" ? CaretRightIcon : CaretDownIcon;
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
  StatGroup,
  Stat,
  StatLabel,
  StatValue,
  StatDetail,
  StatFacts,
  StatFact,
  StatFactLabel,
  StatFactValue,
  StatCards,
  StatCard,
  StatAction,
};
