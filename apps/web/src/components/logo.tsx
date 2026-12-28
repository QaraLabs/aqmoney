import { cn } from "cn";

// The tört qulaq mark (DESIGN.md, Logo), from `design/logo/`: four petals that meet at their
// points. Two are the logo gold, which does not change with the theme, and two the text colour,
// with no tile behind it. The view box is the mark's own bounds, a square, so a height class sizes
// the whole mark and nothing is cut.
/** The petals' paths, for a picture drawn outside the DOM. */
export const LOGO_VIEW = { origin: 16, size: 68 } as const;
export const GOLD_PETALS =
  "M46 46H31A15 15 0 0 1 16 31A15 15 0 0 1 31 16A15 15 0 0 1 46 31ZM54 54H69A15 15 0 0 1 84 69A15 15 0 0 1 69 84A15 15 0 0 1 54 69Z";
export const INK_PETALS =
  "M54 46V31A15 15 0 0 1 69 16A15 15 0 0 1 84 31A15 15 0 0 1 69 46ZM46 54V69A15 15 0 0 1 31 84A15 15 0 0 1 16 69A15 15 0 0 1 31 54Z";

function Logo({
  inverted = false,
  className,
  ...props
}: React.ComponentProps<"svg"> & { inverted?: boolean }) {
  return (
    <svg
      data-slot="logo"
      viewBox="16 16 68 68"
      role="img"
      className={cn("h-5 w-auto shrink-0", className)}
      {...props}
    >
      <path className="fill-brand" d={inverted ? INK_PETALS : GOLD_PETALS} />
      <path className="fill-foreground" d={inverted ? GOLD_PETALS : INK_PETALS} />
    </svg>
  );
}

export { Logo };
