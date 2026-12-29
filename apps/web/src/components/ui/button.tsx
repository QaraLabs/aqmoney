import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-4xl border border-transparent font-medium whitespace-nowrap transition-all outline-none select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline:
          "border-input bg-transparent hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        // A ghost button whose icon or label sits back in muted ink until hovered: tool
        // buttons beside content (the rail, a group's chevron, a field's clear button).
        quiet:
          "text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:text-foreground",
        // a muted name that acts, with no fill of its own: a group's name in the accounts panel
        label: "text-muted-foreground hover:text-foreground",
        // The primary action floating over a screen (the phone's New transaction): a floating
        // layer, so it is the one button that takes the shadow.
        floating: "bg-primary text-primary-foreground shadow-2xl hover:bg-primary/90",
        // a lesser action floating over it (the phone's Scan receipt)
        "floating-quiet":
          "bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/5 hover:bg-selected",
        // a row of a phone's full-width form: no fill of its own, the form draws the lines between
        row: "justify-start rounded-none font-normal hover:bg-accent aria-expanded:bg-accent",
        // a key of the amount keypad, edge to edge with the next: a digit, or its arithmetic
        key: "rounded-none bg-muted font-normal active:bg-selected",
        operator: "rounded-none bg-selected font-normal active:bg-muted",
        destructive: "bg-destructive/12 text-destructive hover:bg-destructive/20",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-control gap-2 px-4 type-control has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        sidebar:
          "h-10 w-full justify-start gap-3 rounded-lg px-3 text-sm [&_svg:not([class*='size-'])]:size-5",
        xs: "h-7 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-control-sm gap-1.5 px-3.5 type-control has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 max-sm:px-3",
        lg: "h-12 gap-2 px-5 text-base has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-control",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-control-sm",
        // a key of the amount keypad: shorter on a short screen, so the form above it keeps its room
        key: "h-[clamp(2.25rem,6.4dvh,3.5rem)] w-full text-2xl tabular-nums [&_svg:not([class*='size-'])]:size-6",
        row: "h-row w-full min-w-0 gap-4 px-4 type-title [&_svg:not([class*='size-'])]:size-5",
        // an item of a phone's bottom bar: the icon over its name
        bar: "h-14 min-w-0 flex-col gap-0.5 rounded-2xl px-0.5 text-[0.6875rem] tracking-tight [&_svg:not([class*='size-'])]:size-6",
        // a screen's period as its title: the title's own text, its hover fill hanging outside it
        title: "h-control -ml-2.25 gap-2 rounded-lg px-2 type-page",
        "icon-lg": "size-12 [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
