import { cn } from "cn";

// A section of the page's panel (DESIGN.md, Layout): a title over its content, on the panel's own
// surface. It draws no box and adds no inset, so every section's text starts on the page's edge;
// the space the page puts between sections is what separates them.
// In the glass look the content is a card on the page's grey, its title over it. `plain` leaves out the card where
// the content is a figure or a chart that stands on the page itself.

function Card({
  className,
  plain = false,
  ...props
}: React.ComponentProps<"div"> & { plain?: boolean }) {
  return (
    <div
      data-slot="card"
      data-plain={plain || undefined}
      className={cn(
        "group/card flex flex-col gap-4 text-sm text-card-foreground glass:gap-3",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid min-h-control-sm shrink-0 auto-rows-min content-center items-center gap-x-2 gap-y-1 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto]",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("font-heading type-title glass:text-xl", className)}
      {...props}
    />
  );
}

// Under the title and the action, across both, so a long one never narrows the title.
function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("col-span-full text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-start-1 self-center justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn(
        "glass:empty:hidden glass:group-not-data-plain/card:rounded-panel glass:group-not-data-plain/card:bg-card glass:group-not-data-plain/card:p-4 glass:sm:group-not-data-plain/card:p-6",
        className,
      )}
      {...props}
    />
  );
}

// Lines of a form or a list in one card (`card-lines` in styles.css).
function CardLines({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="card-lines" className={cn("flex flex-col card-lines", className)} {...props} />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center", className)} {...props} />;
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
  CardLines,
};
