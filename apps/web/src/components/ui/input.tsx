import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A search field's clear button (Chrome, Safari) keeps its room even while hidden on an empty
// field, which cut the end off the placeholder. It is taken out until there is text to clear.
//
// `cell` is a field that is a figure in a table until it is used: no outline at rest, right-aligned
// tabular numerals, the hover fill and focus ring of every field.
// `quiet` is the same in a line of label text: the figure reads as text, muted, until it is used.
const inputVariants = cva(
  "w-full min-w-0 border bg-transparent transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-faint hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 placeholder-shown:[&::-webkit-search-cancel-button]:hidden",
  {
    variants: {
      variant: {
        default: "h-control rounded-4xl border-input px-4 py-1 text-base md:text-sm",
        cell: "h-8 rounded-lg border-transparent px-2 text-right text-sm tabular-nums",
        quiet:
          "h-7 rounded-lg border-transparent px-2 text-right type-label text-muted-foreground tabular-nums placeholder:text-muted-foreground hover:border-input focus:text-foreground pointer-coarse:h-9",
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
