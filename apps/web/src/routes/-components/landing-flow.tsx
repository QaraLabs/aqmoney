import { cn } from "cn";

// The landing page's words (DESIGN.md, Landing) written on the app's cash flow. The month's money comes in
// from the left edge as one stream and parts into its categories; the headline's two lines and the line
// under it lie on a stream each. The widths are for the eye; nothing here is a figure.
//
// Heights are in hundredths of the headline's own size, so the streams stay under its lines at any
// width. Across, the picture stretches to the window.

const WIDTH = 1440;
/** How far the top stream rises, so how far the picture begins above it. */
const RISE = 106;
/** Where the money is still all one colour's, and where each stream has its own. */
const TINT = 0.085;

interface Stream {
  /** How tall it is beside the words, and on a phone, where the line under the headline is larger. */
  readonly height: { readonly wide: number; readonly phone: number };
  readonly color: string;
  /** How far down it goes on the way to the right edge: beside the words, and on a phone below them. */
  readonly down: { readonly wide: number; readonly phone: number };
  /** Where it begins to turn, from the left, when it is beside the words. */
  readonly turn: number;
}

const both = (height: number) => ({ wide: height, phone: height });

// From the top down. The first three carry the words, so they lie flat for as long as those are.
const STREAMS: ReadonlyArray<Stream> = [
  { height: both(120), color: "var(--flow-1)", down: { wide: -RISE, phone: 0 }, turn: 1100 },
  { height: both(106), color: "var(--flow-2)", down: { wide: -82, phone: 0 }, turn: 1100 },
  {
    height: { wide: 44, phone: 74 },
    color: "var(--flow-3)",
    down: { wide: -55, phone: 0 },
    turn: 1100,
  },
  { height: both(28), color: "var(--flow-4)", down: { wide: -27, phone: 20 }, turn: 1100 },
  { height: both(20), color: "var(--flow-5)", down: { wide: 0, phone: 48 }, turn: 700 },
  { height: both(12), color: "var(--flow-6)", down: { wide: 27, phone: 80 }, turn: 160 },
  { height: both(8), color: "var(--flow-7)", down: { wide: 53, phone: 114 }, turn: 120 },
];

type Layout = "wide" | "phone";

/** The streams as bands, as tall at one end as at the other, and how tall the picture is. */
function picture(layout: Layout) {
  let top = RISE;
  const bands = STREAMS.map(({ height, color, down, turn: beside }) => {
    const start = top;
    top += height[layout];
    const end = start + down[layout];
    const turn = layout === "wide" ? beside : 0;
    const half = (turn + WIDTH) / 2;
    // a hair taller than it is, under the next one, so no seam shows between them
    const deep = height[layout] + 1;
    return {
      color,
      path:
        `M0 ${start}H${turn}C${half} ${start} ${half} ${end} ${WIDTH} ${end}V${end + deep}` +
        `C${half} ${end + deep} ${half} ${start + deep} ${turn} ${start + deep}H0Z`,
    };
  });
  return { bands, height: top + (STREAMS.at(-1)?.down[layout] ?? 0) };
}

// The classes' heights are the pictures' own, in the headline's size.
const LAYOUTS = [
  { name: "wide", ...picture("wide"), className: "h-[4.97em] max-sm:hidden" },
  { name: "phone", ...picture("phone"), className: "h-[5.88em] sm:hidden" },
];

/** The headline, the line under it and the flow they lie on, with room for the streams below. */
export function LandingFlow({
  title,
  lead,
  className,
}: {
  title: string;
  lead: string;
  className?: string;
}) {
  return (
    <div className="relative isolate pt-[0.16em] pb-[1.85em] text-[min(10.2vw,12svh)] text-brand-foreground sm:pb-[0.75em] sm:text-[min(7.4vw,12svh,116px)]">
      {LAYOUTS.map(({ name, bands, height, className: size }) => (
        // It runs in once as the page opens, and brings the words with it.
        <svg
          key={name}
          aria-hidden
          viewBox={`0 0 ${WIDTH} ${height}`}
          preserveAspectRatio="none"
          className={cn(
            "pointer-events-none absolute inset-x-0 -top-[1.06em] -z-1 w-full animate-landing-flow motion-reduce:animate-none",
            size,
          )}
        >
          {bands.map(({ color, path }, i) => {
            const id = `landing-flow-${name}-${i}`;
            return (
              <g key={id}>
                <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={WIDTH * TINT}>
                  <stop offset={0} stopColor="var(--flow-1)" />
                  <stop offset={1} stopColor={color} />
                </linearGradient>
                <path d={path} fill={`url(#${id})`} />
              </g>
            );
          })}
        </svg>
      ))}
      <div className={className}>
        <h1 className="max-w-[8.8em] leading-none font-medium tracking-[-0.05em] text-balance">
          {title}
        </h1>
        <p className="mt-[0.1em] flex h-[0.74em] items-center font-medium whitespace-nowrap sm:h-[0.44em]">
          <span className="text-[0.38em] sm:text-[max(0.18em,14px)]">{lead}</span>
        </p>
      </div>
    </div>
  );
}
