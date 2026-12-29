import { cn } from "cn";

// The landing page's background (DESIGN.md, Landing): the app's cash flow. The month's money comes in
// from the left edge as one stream, parts behind the words, and runs off the right edge as its
// categories, what stays the widest and on top. The widths are for the eye; nothing here is a figure.

const WIDTH = 1440;
const HEIGHT = 650;
/** The top of the one stream they all come from. */
const TOP = 105;

interface Stream {
  readonly width: number;
  readonly color: string;
  /** Its middle at the right edge. */
  readonly end: number;
  /** Where it leaves the others and where it is level again, from the left. */
  readonly turn: readonly [number, number];
}

// From the top down. The lower ones leave first, so none crosses another.
const STREAMS: ReadonlyArray<Stream> = [
  { width: 130, color: "var(--income)", end: 75, turn: [260, 1180] },
  { width: 72, color: "var(--category-8)", end: 222, turn: [200, 1220] },
  { width: 48, color: "var(--category-2)", end: 326, turn: [230, 1240] },
  { width: 32, color: "var(--category-3)", end: 412, turn: [170, 1200] },
  { width: 24, color: "var(--category-5)", end: 487, turn: [140, 1160] },
  { width: 14, color: "var(--category-6)", end: 549, turn: [110, 1120] },
  { width: 10, color: "var(--category-7)", end: 601, turn: [80, 1080] },
];

/** The streams as bands, as tall at one end as at the other. */
const BANDS = STREAMS.map(({ width, color, end, turn: [turn, level] }, i) => {
  const top = STREAMS.slice(0, i).reduce((sum, stream) => sum + stream.width, TOP);
  const bottom = top + width;
  const half = (turn + level) / 2;
  const [endTop, endBottom] = [end - width / 2, end + width / 2];
  return {
    color,
    path:
      `M0 ${top}H${turn}C${half} ${top} ${half} ${endTop} ${level} ${endTop}H${WIDTH}` +
      `V${endBottom}H${level}C${half} ${endBottom} ${half} ${bottom} ${turn} ${bottom}H0Z`,
  };
});

export function LandingFlow({ className }: { className?: string }) {
  return (
    // It runs in once as the page opens. It takes the window's width whatever that is, so a phone
    // sees the whole of it, and it fades where the words are.
    <svg
      aria-hidden
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className={cn(
        "pointer-events-none animate-landing-flow mask-[radial-gradient(ellipse_65%_46%_at_50%_38%,rgb(0_0_0/0.2)_40%,black)] motion-reduce:animate-none sm:mask-[radial-gradient(ellipse_40%_46%_at_50%_38%,rgb(0_0_0/0.22)_30%,black)]",
        className,
      )}
    >
      {BANDS.map(({ color, path }, i) => {
        const id = `landing-flow-${i}`;
        return (
          <g key={id}>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={WIDTH} y2={0}>
              <stop offset={0.3} stopColor="var(--income)" stopOpacity={0.36} />
              <stop offset={0.75} stopColor={color} stopOpacity={0.4} />
              <stop offset={1} stopColor={color} stopOpacity={0.42} />
            </linearGradient>
            <path d={path} fill={`url(#${id})`} />
          </g>
        );
      })}
    </svg>
  );
}
