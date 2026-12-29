import { cn } from "cn";

import { m } from "#/shared/i18n/messages.js";

// The landing page's drawings after the flow (DESIGN.md, Landing). They go on with it: the money is
// a liquid, so a budget is jars that fill, bills are drops on a month, and savings are layers that
// settle. They take the category colours at the flow's strength, say nothing their section's words
// do not, and hold no figures. The jars and layers rise as they are scrolled into view; a browser
// without scroll timelines shows them full.

const rises =
  "animate-landing-rise [animation-range:entry_40%_cover_45%] [animation-timeline:view()] motion-reduce:animate-none";

interface Jar {
  readonly name: () => string;
  readonly color: string;
  /** Its height, a share of the picture's, and how full it is. */
  readonly height: string;
  readonly full: string;
}

// From low to high, so the section's words stand over the low ones.
const JARS: ReadonlyArray<Jar> = [
  {
    name: m.landing_category_health,
    color: "text-(--category-7)",
    height: "h-[24%]",
    full: "h-[30%]",
  },
  {
    name: m.landing_category_leisure,
    color: "text-(--category-6)",
    height: "h-[32%]",
    full: "h-[78%]",
  },
  {
    name: m.landing_category_transport,
    color: "text-(--category-5)",
    height: "h-[42%]",
    full: "h-[46%]",
  },
  {
    name: m.landing_category_shopping,
    color: "text-(--category-2)",
    height: "h-[56%]",
    full: "h-[88%]",
  },
  {
    name: m.landing_category_food,
    color: "text-(--category-3)",
    height: "h-[74%]",
    full: "h-[58%]",
  },
  {
    name: m.landing_category_home,
    color: "text-(--category-8)",
    height: "h-full",
    full: "h-[70%]",
  },
];

/** A jar for each category, as tall as its limit and as full as what is spent. */
export function JarsPicture({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("grid grid-cols-6 items-end gap-2 sm:gap-6", className)}>
      {JARS.map(({ name, color, height, full }) => (
        <div key={color} className="flex h-full flex-col justify-end gap-3">
          <div
            className={cn(
              "relative overflow-clip rounded-t-md rounded-b-[16px] bg-foreground/5 sm:rounded-b-[36px]",
              height,
            )}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className={cn("absolute inset-x-0 bottom-0 w-full origin-bottom", full, color, rises)}
            >
              <path
                d="M0 3C18 -1 32 -1 50 3S82 7 100 3V100H0Z"
                fill="currentColor"
                opacity={0.45}
              />
            </svg>
          </div>
          <span className="truncate text-center type-label text-muted-foreground max-sm:hidden">
            {name()}
          </span>
        </div>
      ))}
    </div>
  );
}

interface Bill {
  readonly day: number;
  readonly name: () => string;
  readonly color: string;
  readonly missed?: boolean;
}

const BILLS: ReadonlyArray<Bill> = [
  { day: 5, name: m.landing_bill_rent, color: "text-(--category-8)" },
  { day: 9, name: m.landing_bill_gym, color: "text-caution", missed: true },
  { day: 15, name: m.landing_bill_internet, color: "text-(--category-2)" },
  { day: 20, name: m.landing_bill_salary, color: "text-income" },
  { day: 24, name: m.landing_bill_music, color: "text-(--category-6)" },
];

/** A month of dots, a drop on each day something is due; the one that was missed is an empty one. */
export function MonthPicture({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("grid grid-cols-7", className)}>
      {Array.from({ length: 31 }, (_, i) => {
        const bill = BILLS.find(({ day }) => day === i + 1);
        return (
          <div
            key={i}
            className={cn(
              "relative flex aspect-square items-center justify-center",
              i === 0 && "col-start-2",
            )}
          >
            {bill ? (
              <>
                {/* the mark's petal, its tip up */}
                <svg
                  viewBox="-2 -2 34 34"
                  className={cn("size-[62%] rotate-[-135deg]", bill.color)}
                >
                  <path
                    d="M30 30H15A15 15 0 1 1 30 15Z"
                    fill={bill.missed ? "none" : "currentColor"}
                    fillOpacity={0.5}
                    stroke="currentColor"
                    strokeWidth={bill.missed ? 1.5 : 0}
                    strokeDasharray="3 3"
                  />
                </svg>
                <span className="absolute top-[86%] type-label whitespace-nowrap text-muted-foreground">
                  {bill.name()}
                </span>
              </>
            ) : (
              <span className="size-1.5 rounded-full bg-foreground/15" />
            )}
          </div>
        );
      })}
    </div>
  );
}

const WIDTH = 1200;
const BASE = 400;
/** The top of each layer over the base, month by month, the lowest first. */
const ACCOUNTS = [70, 82, 64, 88, 76, 60, 84, 72, 92, 78, 86, 80, 90];
const SAVINGS = [96, 116, 110, 144, 146, 142, 180, 186, 222, 228, 256, 270, 300];
const EARNED = [97, 118, 114, 150, 155, 154, 196, 206, 246, 258, 292, 314, 352];
const LOANS = [-46, -44, -40, -38, -34, -31, -28, -24, -21, -17, -13, -9, -5];

/** A soft line over the values, bending at each and passing halfway between them. */
function line(values: ReadonlyArray<number>) {
  const step = WIDTH / (values.length - 1);
  const [first = 0] = values;
  const bends = values.slice(1).map((value, i) => {
    const before = values[i] ?? value;
    return `Q${i * step} ${BASE - before} ${(i + 0.5) * step} ${BASE - (before + value) / 2}`;
  });
  return `M0 ${BASE - first}${bends.join("")}L${WIDTH} ${BASE - (values.at(-1) ?? 0)}`;
}

/** The area under a line, down to the base (or up to it, for what is owed). */
const area = (values: ReadonlyArray<number>) => `${line(values)}V${BASE}H0Z`;

// The highest first: each layer covers the part of the one behind it that is below its own top.
const LAYERS = [
  { path: area(EARNED), color: "text-income" },
  { path: area(SAVINGS), color: "text-savings" },
  { path: area(ACCOUNTS), color: "text-muted-foreground" },
  { path: area(LOANS), color: "text-negative" },
];

/** Net worth settling in layers over a year, to the edges of the window. */
export function LayersPicture({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative", className)}>
      <svg
        viewBox={`0 0 ${WIDTH} 450`}
        preserveAspectRatio="none"
        className={cn("size-full origin-bottom", rises)}
      >
        {LAYERS.map(({ path, color }) => (
          <g key={color} className={color}>
            <path d={path} className="fill-background" />
            <path d={path} fill="currentColor" opacity={0.45} />
          </g>
        ))}
      </svg>
    </div>
  );
}
