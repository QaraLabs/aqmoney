import { cn } from "cn";
import { useEffect, useRef, useState } from "react";

// Layout helpers for the design system page, adapted from the shadcn skill's showcase helpers.
// The page is a developer reference, so its copy is English only and not in the message files.

export function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="type-headline text-foreground">
          {title}
        </h2>
        {description && <p className="max-w-prose text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** One example: a caption and a stage. The stage is a surface unless the example needs the page
 *  itself, such as a Card, which must not sit in another surface. */
export function Example({
  title,
  caption,
  stage = "surface",
  verdict,
  className,
  children,
}: {
  title: string;
  caption?: string;
  stage?: "surface" | "page";
  verdict?: "do" | "dont";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <figure className={cn("flex min-w-0 flex-col gap-2", className)}>
      <figcaption className="flex flex-col gap-0.5">
        <span className="type-label">
          {verdict === "do" && <span className="text-income">Do · </span>}
          {verdict === "dont" && <span className="text-negative">Don’t · </span>}
          {title}
        </span>
        {caption && <span className="type-label font-normal text-muted-foreground">{caption}</span>}
      </figcaption>
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-start gap-3",
          stage === "surface" ? "rounded-2xl bg-surface p-6" : "py-1",
        )}
      >
        {children}
      </div>
    </figure>
  );
}

const defaultStates = ["default", "hover", "focus", "active", "disabled"] as const;

/** Variants down the side, states across the top, every cell pinned without interaction. */
export function StateMatrix<Row extends string>({
  rows,
  states = defaultStates,
  render,
}: {
  rows: ReadonlyArray<Row>;
  states?: ReadonlyArray<string>;
  render: (row: Row, state: string) => React.ReactNode;
}) {
  return (
    <div className="w-full overflow-x-auto">
      <table className="border-separate border-spacing-x-3 border-spacing-y-3">
        <thead>
          <tr>
            <th />
            {states.map((state) => (
              <th
                key={state}
                scope="col"
                className="text-left font-mono type-label font-normal text-muted-foreground"
              >
                {state}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th
                scope="row"
                className="pr-2 text-left font-mono type-label font-normal text-muted-foreground"
              >
                {row}
              </th>
              {states.map((state) => (
                <td key={state}>{render(row, state)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Spread onto a component to pin a state without interaction (see the custom variants in
 *  styles.css). */
export function previewState(state: string) {
  if (state === "disabled") {
    return { disabled: true };
  }
  if (state === "hover" || state === "focus" || state === "active") {
    return { "data-preview": state };
  }
  return {};
}

// Resolves any CSS colour (hex, rgb, color-mix) to sRGB by painting one pixel over a backdrop.
function toRgb(color: string, backdrop: string): [number, number, number] | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }
  context.fillStyle = backdrop;
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

function luminance(rgb: [number, number, number]) {
  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** A surface with "Aa" in a foreground role, its tokens, and the contrast measured live. It
 *  measures again when the theme class on <html> changes. */
export function ColorPair({
  name,
  background,
  foreground,
}: {
  name: string;
  background: string;
  foreground: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const style = getComputedStyle(element);
      const page = getComputedStyle(document.body).backgroundColor;
      const bg = toRgb(style.backgroundColor, page);
      if (!bg) {
        return;
      }
      const fg = toRgb(style.color, `rgb(${bg.join(" ")})`);
      if (!fg) {
        return;
      }
      const [light, dark] = [luminance(bg), luminance(fg)].sort((x, y) => y - x);
      setRatio(((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05));
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const level =
    ratio === null
      ? ""
      : ratio >= 7
        ? "AAA"
        : ratio >= 4.5
          ? "AA"
          : ratio >= 3
            ? "AA large"
            : "Fail";

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={ref}
        // The pair is chosen at runtime, so its colours are inline variables.
        style={{ backgroundColor: `var(--${background})`, color: `var(--${foreground})` }}
        className="flex h-20 items-end justify-between rounded-xl p-3 ring-1 ring-border"
      >
        <span className="type-title">Aa</span>
        {ratio !== null && (
          <span className="font-mono type-label font-normal tabular-nums">
            {ratio.toFixed(2)} {level}
          </span>
        )}
      </div>
      <div className="flex flex-col">
        <span className="type-label">{name}</span>
        <span className="font-mono type-label font-normal text-muted-foreground">
          --{background} / --{foreground}
        </span>
      </div>
    </div>
  );
}

/** A token as a chip of colour with its name. */
export function Swatch({ token, use }: { token: string; use: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden
        style={{ backgroundColor: `var(--${token})` }}
        className="size-10 shrink-0 rounded-xl ring-1 ring-border"
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-mono type-label font-normal">{token}</span>
        <span className="truncate type-label font-normal text-muted-foreground">{use}</span>
      </span>
    </div>
  );
}
