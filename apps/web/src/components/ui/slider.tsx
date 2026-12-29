import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";

// One value on a line (DESIGN.md, Slider), for a figure that is tried rather than typed: the chart
// beside it follows as it moves. The filled part is in ink, as every control that is on.

function Slider({
  className,
  "aria-label": ariaLabel,
  valueText,
  ...props
}: Omit<SliderPrimitive.Root.Props<number>, "className"> & {
  className?: string;
  "aria-label": string;
  /** What the value reads as, when the number alone does not say. */
  valueText?: string;
}) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      thumbAlignment="edge"
      className={cn("w-full", className)}
      {...props}
    >
      <SliderPrimitive.Control className="flex h-control-sm w-full touch-pan-y items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative h-1.5 w-full grow rounded-full bg-foreground/12 select-none"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="h-full rounded-full bg-foreground select-none"
          />
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            aria-label={ariaLabel}
            getAriaValueText={valueText === undefined ? null : () => valueText}
            className="block size-4 shrink-0 rounded-full border-2 border-background bg-foreground ring-ring/50 select-none hover:ring-4 has-focus-visible:ring-4"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
