import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A category's or a movement's icon: a filled glyph on a solid disc of its colour (DESIGN.md, Color),
// 40px, 28px at `size="sm"`, or 52px at `lg` where it is a round button itself. The glyph takes the page's ground, which reads on every disc, as the
// colours are held to a range that reads on that same ground. A category brings its own colour from
// ZenMoney at runtime (`color`); a money meaning uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-surface [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default: "size-chip text-base [&_svg:not([class*='size-'])]:size-5",
        sm: "size-chip-sm text-xs [&_svg:not([class*='size-'])]:size-4",
        lg: "size-13 text-xl [&_svg:not([class*='size-'])]:size-6.5",
      },
      tone: {
        neutral: "bg-selected text-foreground",
        // one that can be picked, and is not
        quiet: "bg-surface-raised text-foreground",
        // Not yet happened: the disc stays quiet and the glyph muted.
        planned: "bg-surface-raised text-muted-foreground",
        income: "bg-income",
        negative: "bg-negative",
        savings: "bg-savings",
        // the iPhone app keeps colour for money that changes, and a move changes nothing
        transfer: "bg-transfer glass:bg-selected glass:text-foreground",
        // Reads `--chip`, set from the `color` prop.
        category: "bg-(--chip)",
      },
      // the glyph alone in its colour, without the disc: a phone's ranked list
      bare: {
        true: "size-6 bg-transparent text-(--chip,var(--on-surface)) [&_svg:not([class*='size-'])]:size-5.5",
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

function IconChip({ color, tone, size, bare, planned, className, style, ...props }: IconChipProps) {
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
        iconChipVariants({ tone: planned ? "planned" : color ? "category" : tone, size, bare }),
        className,
      )}
      style={chipStyle}
      {...props}
    />
  );
}

export { IconChip, iconChipVariants };
export type { IconChipProps };
