import { cn } from "cn";

// One key cap (DESIGN.md, Components), at shadcn's stock small size. Its colours are tints of the
// ink it sits on, so it reads on every surface: an 8% ink cap with 80% ink on the page, cards and
// menus (6.4:1 or more in both themes), a 15% cap in the tooltip's own inverted ink (11:1 or
// more), and the button's own colour at 12% inside a button.

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-foreground/8 px-1 font-sans text-xs font-medium text-foreground/80 select-none in-data-[slot=tooltip-content]:bg-current/15 in-data-[slot=tooltip-content]:text-current in-data-[slot=button]:bg-current/12 in-data-[slot=button]:text-current [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
