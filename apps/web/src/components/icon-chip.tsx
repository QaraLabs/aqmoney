import { IconContext } from "@phosphor-icons/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A 40px round chip (32px at `size="sm"`): a 16% fill of its colour under the icon in the full colour (DESIGN.md,
// Color). A category brings its own colour from ZenMoney at runtime (`color`); a money meaning
// uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-full [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default:
          "size-chip [&_svg:not([class*='size-'])]:size-5 [&_[data-slot=icon-chip-mask]]:size-5",
        sm: "size-chip-sm [&_svg:not([class*='size-'])]:size-[18px] [&_[data-slot=icon-chip-mask]]:size-[18px]",
      },
      tone: {
        neutral: "bg-surface-raised text-muted-foreground",
        income: "bg-income/16 text-income",
        negative: "bg-negative/16 text-negative",
        savings: "bg-savings/16 text-savings",
        transfer: "bg-transfer/16 text-transfer",
        // Reads `--chip`, set from the `color` prop.
        category: "bg-[color-mix(in_oklab,var(--chip)_16%,transparent)] text-(--chip)",
      },
      // Planned, not yet happened: an empty dashed ring around a muted outline icon, whatever the
      // tone (DESIGN.md, Planned operations).
      planned: {
        true: "border border-dashed border-muted-foreground bg-transparent text-muted-foreground",
        false: "",
      },
    },
    defaultVariants: { tone: "neutral", size: "default", planned: false },
  },
);

interface IconChipProps
  extends React.ComponentProps<"span">, Omit<VariantProps<typeof iconChipVariants>, "tone"> {
  /** A category colour (any CSS colour). Takes precedence over `tone`. */
  color?: string;
  tone?: Exclude<VariantProps<typeof iconChipVariants>["tone"], "category">;
}

// Icons in a tinted chip are drawn filled: a thin outline goes wiry on a coloured ground.
const filled = { weight: "fill" } as const;
const outlined = { weight: "regular" } as const;

function IconChip({
  color,
  tone,
  size,
  planned,
  className,
  style,
  children,
  ...props
}: IconChipProps) {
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
        iconChipVariants({ tone: planned ? "neutral" : color ? "category" : tone, size, planned }),
        className,
      )}
      style={chipStyle}
      {...props}
    >
      <IconContext.Provider value={planned ? outlined : filled}>{children}</IconContext.Provider>
    </span>
  );
}

// A one-colour image drawn in the chip's colour, sized as the chip sizes an icon: ZenMoney's
// category artwork is a file, not a component, so it paints `currentColor` through the file as
// a mask. The URL is the one runtime value.
function IconChipMask({
  src,
  className,
  style,
  ...props
}: { src: string } & React.ComponentProps<"span">) {
  return (
    <span
      data-slot="icon-chip-mask"
      className={cn("shrink-0 bg-current mask-contain mask-center mask-no-repeat", className)}
      style={{ ...style, maskImage: `url("${src}")` }}
      {...props}
    />
  );
}

export { IconChip, IconChipMask, iconChipVariants };
export type { IconChipProps };
