import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A search field's clear button (Chrome, Safari) keeps its room even while hidden on an empty
// field, which cut the end off the placeholder. It is taken out until there is text to clear.
//
// `figure` is a field in a column of figures: filled at rest, so it reads as a field beside figures
// that cannot be typed, with right-aligned tabular numerals.
const inputVariants = cva(
  "w-full min-w-0 border bg-transparent transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-faint hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 placeholder-shown:[&::-webkit-search-cancel-button]:hidden",
  {
    variants: {
      variant: {
        default:
          "h-control rounded-4xl border-input px-4 py-1 text-base md:text-sm glass:border-transparent glass:bg-surface-raised",
        figure:
          "h-8 rounded-lg border-transparent bg-surface-raised px-2 text-right tabular-nums placeholder:text-muted-foreground hover:border-input hover:bg-surface-raised max-sm:px-1.5 pointer-coarse:h-9",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Input({
  className,
  type,
  variant,
  ...props
}: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(inputVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Input };
