import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1.5 rounded-4xl font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground aria-pressed:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-selected [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-input bg-transparent hover:bg-accent glass:border-transparent glass:text-foreground",
        // a choice among a few, fully rounded: a category in the transaction editor
        chip: "rounded-full border border-input bg-transparent text-foreground aria-pressed:border-outline-strong glass:border-transparent glass:bg-surface-raised glass:aria-pressed:border-transparent glass:aria-pressed:bg-selected",
        // a round button over its name: a category in a phone's form
        circle:
          "min-w-0 flex-1 flex-col rounded-2xl bg-transparent font-normal text-foreground hover:bg-transparent aria-pressed:bg-transparent aria-pressed:font-semibold",
        // a series in a chart's legend: its swatch and name, with nothing behind them
        legend: "bg-transparent font-normal aria-pressed:bg-transparent",
      },
      size: {
        default:
          "h-control min-w-control px-4 type-control has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        sm: "h-control-sm min-w-control-sm px-3.5 type-control has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 max-sm:px-3",
        // a pill as tall as `sm` in the label size, where a few names share a narrow row
        xs: "h-control-sm px-2.5 type-label has-data-[icon=inline-start]:pl-2",
        // text that starts on its column's edge, its hover fill hanging outside it
        text: "h-7 px-2 type-label",
        lg: "h-12 min-w-12 px-5 text-sm has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        circle: "gap-1.5 px-0.5 pb-1.5 text-[0.75rem]/4",
        // an icon alone, one control square: a choice in a grid of icons or colours
        icon: "size-control",
        // an icon alone beside a label, as Button's `icon-xs`: a group header's eye
        "icon-xs": "size-7",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
