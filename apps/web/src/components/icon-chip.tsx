import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A category's or a movement's icon: a filled glyph on a solid disc of its colour (DESIGN.md, Color),
// 40px, or 28px at `size="sm"`. The glyph takes the page's ground, which reads on every disc, as the
// colours are held to a range that reads on that same ground. A category brings its own colour from
// ZenMoney at runtime (`color`); a money meaning uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-surface [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default: "size-chip text-base [&_svg:not([class*='size-'])]:size-5",
        sm: "size-chip-sm text-xs [&_svg:not([class*='size-'])]:size-4",
      },
      tone: {
        neutral: "bg-selected text-foreground",
        // Not yet happened: the disc stays quiet and the glyph muted.
        planned: "bg-surface-raised text-muted-foreground",
        income: "bg-income",
        negative: "bg-negative",
        savings: "bg-savings",
        transfer: "bg-transfer",
        // Reads `--chip`, set from the `color` prop.
        category: "bg-(--chip)",
      },
    },
    defaultVariants: { tone: "neutral", size: "default" },
  },
);

interface IconChipProps
  extends React.ComponentProps<"span">, Omit<VariantProps<typeof iconChipVariants>, "tone"> {
  /** A category colour (any CSS colour). Takes precedence over `tone`. */
  color?: string;
  tone?: Exclude<VariantProps<typeof iconChipVariants>["tone"], "category" | "planned">;
  /** Not yet happened: muted, whatever the tone (DESIGN.md, Schedule). */
  planned?: boolean | undefined;
}

function IconChip({ color, tone, size, planned, className, style, ...props }: IconChipProps) {
  // The one runtime value: the category's colour; a planned chip takes none.
  const chipStyle: React.CSSProperties & { "--chip"?: string } = {
    ...style,
    "--chip": planned ? undefined : color,
  };
  return (
    <span
      data-slot="icon-chip"
      aria-hidden
      className={cn(
        iconChipVariants({ tone: planned ? "planned" : color ? "category" : tone, size }),
        className,
      )}
      style={chipStyle}
      {...props}
    />
  );
}

export { IconChip, iconChipVariants };
export type { IconChipProps };
