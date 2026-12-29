import { cn } from "cn";

import { m } from "#/shared/i18n/messages.js";

// The landing page's one picture (DESIGN.md, Landing): the app's cash flow turned on its side. The
// month's money falls from the headline, parts into its categories, and what stays runs on down
// into the window under it. The shares are the demo's, rounded; nothing here is a figure.

const WIDTH = 1440;
const HEIGHT = 600;
const MIDDLE = WIDTH / 2;
/** How wide what stays is; it runs down the middle, the rest beside it. */
const KEPT = 120;

interface Stream {
  readonly width: number;
  /** How far from the middle it ends. */
  readonly reach: number;
  /** Where it starts to turn, where it has turned, and where it ends, from the top. */
  readonly down: readonly [number, number, number];
  readonly color: string;
  readonly label: () => string;
  /** The window that has room for the name; a narrower one cuts the stream off at its edge. */
  readonly from?: string;
}

// From the middle out. The outer ones turn first, so none crosses another.
const LEFT: ReadonlyArray<Stream> = [
  {
    width: 16,
    reach: 170,
    down: [165, 455, 505],
    color: "var(--category-6)",
    label: m.landing_flow_leisure,
  },
  {
    width: 32,
    reach: 335,
    down: [70, 425, 455],
    color: "var(--category-3)",
    label: m.landing_flow_food,
    from: "max-md:hidden",
  },
  {
    width: 72,
    reach: 545,
    down: [0, 430, 480],
    color: "var(--category-8)",
    label: m.landing_flow_home,
    from: "max-xl:hidden",
  },
];
const RIGHT: ReadonlyArray<Stream> = [
  {
    width: 12,
    reach: 190,
    down: [195, 480, 530],
    color: "var(--category-7)",
    label: m.landing_flow_health,
  },
  {
    width: 26,
    reach: 350,
    down: [90, 410, 438],
    color: "var(--category-5)",
    label: m.landing_flow_transport,
    from: "max-md:hidden",
  },
  {
    width: 48,
    reach: 530,
    down: [10, 445, 500],
    color: "var(--category-2)",
    label: m.landing_flow_shopping,
    from: "max-xl:hidden",
  },
];

/** The streams of one side with the line each runs along: down, across, and down again. */
const side = (streams: ReadonlyArray<Stream>, sign: 1 | -1) =>
  streams.map((stream, i) => {
    const inner = streams.slice(0, i).reduce((sum, { width }) => sum + width, KEPT / 2);
    const start = MIDDLE + sign * (inner + stream.width / 2);
    const end = MIDDLE + sign * stream.reach;
    const [turn, turned, last] = stream.down;
    const half = (turn + turned) / 2;
    return {
      ...stream,
      end,
      last,
      path: `M${start} 0V${turn}C${start} ${half} ${end} ${half} ${end} ${turned}V${last}`,
    };
  });

const STREAMS = [...side(LEFT, -1), ...side(RIGHT, 1)];

export function LandingFlow({ className }: { className?: string }) {
  return (
    // It runs down once as the page opens. A narrow window shows the middle of it, the outer
    // streams running off its edges.
    <svg
      aria-hidden
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMin slice"
      className={cn(
        "pointer-events-none block w-full animate-landing-flow motion-reduce:animate-none",
        className,
      )}
    >
      <linearGradient id="landing-flow-kept" x1={0} y1={0} x2={0} y2={1}>
        <stop offset={0} stopColor="var(--income)" stopOpacity={0} />
        <stop offset={0.2} stopColor="var(--income)" stopOpacity={0.4} />
        <stop offset={1} stopColor="var(--income)" stopOpacity={0.4} />
      </linearGradient>
      <rect x={MIDDLE - KEPT / 2} width={KEPT} height={HEIGHT} fill="url(#landing-flow-kept)" />
      {STREAMS.map(({ color, width, path, end, last, label, from }) => {
        const id = `landing-flow-${end}`;
        return (
          <g key={id}>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={last}>
              <stop offset={0} stopColor="var(--income)" stopOpacity={0} />
              <stop offset={0.2} stopColor="var(--income)" stopOpacity={0.4} />
              <stop offset={0.65} stopColor={color} stopOpacity={0.45} />
              <stop offset={1} stopColor={color} stopOpacity={0} />
            </linearGradient>
            <path d={path} fill="none" stroke={`url(#${id})`} strokeWidth={width} />
            <text
              x={end}
              y={last + 24}
              textAnchor="middle"
              className={cn("fill-muted-foreground type-label max-sm:text-[21px]", from)}
            >
              {label()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
