import { IconContext } from "@phosphor-icons/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A category's or a movement's icon, in outline and in its colour, in a 24px slot (20px at `size="sm"`)
// with nothing behind it (DESIGN.md, Color). A category brings its own colour from ZenMoney at
// runtime (`color`); a money meaning uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default:
          "size-chip [&_svg:not([class*='size-'])]:size-[22px] [&_[data-slot=icon-chip-mask]]:size-[22px]",
        sm: "size-chip-sm [&_svg:not([class*='size-'])]:size-[18px] [&_[data-slot=icon-chip-mask]]:size-[18px]",
      },
      tone: {
        neutral: "text-muted-foreground",
        income: "text-income",
        negative: "text-negative",
        savings: "text-savings",
        transfer: "text-transfer",
        // Reads `--chip`, set from the `color` prop.
        category: "text-(--chip)",
      },
    },
    defaultVariants: { tone: "neutral", size: "default" },
  },
);

interface IconChipProps
  extends React.ComponentProps<"span">, Omit<VariantProps<typeof iconChipVariants>, "tone"> {
  /** A category colour (any CSS colour). Takes precedence over `tone`. */
  color?: string;
  tone?: Exclude<VariantProps<typeof iconChipVariants>["tone"], "category">;
  /** Not yet happened: the icon muted, whatever the tone (DESIGN.md, Plans). */
  planned?: boolean | undefined;
}

// Outlined, as ZenMoney's own category artwork is, so every icon in a list is of one set.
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
        iconChipVariants({ tone: planned ? "neutral" : color ? "category" : tone, size }),
        className,
      )}
      style={chipStyle}
      {...props}
    >
      <IconContext.Provider value={outlined}>{children}</IconContext.Provider>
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
