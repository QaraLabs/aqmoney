import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";

// The figures under a net worth chart (DESIGN.md, Net worth): one for each part, its swatch the chart's
// legend. They wrap in columns, so a long
// name never pushes an amount out.

export function WorthFigures({ children }: { children: React.ReactNode }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-6 gap-y-4">
      {children}
    </dl>
  );
}

export function WorthFigure({
  color,
  shape = "block",
  label,
  value,
  detail,
  tone = "plain",
  currency,
  hidden,
  signed = false,
  onOpen,
}: {
  color?: string;
  shape?: React.ComponentProps<typeof ChartSwatch>["shape"];
  label: string;
  value: Money;
  /** Said after the amount. */
  detail?: string | undefined;
  tone?: React.ComponentProps<typeof Amount>["tone"];
  currency: CurrencyInfo;
  hidden: boolean;
  signed?: boolean;
  /** Opens what the figure is made of; the whole figure takes the press. */
  onOpen?: () => void;
}) {
  return (
    <div className="relative flex min-w-0 flex-col gap-1">
      <dt className="flex min-w-0 items-center gap-2 text-muted-foreground">
        {color && <ChartSwatch color={color} shape={shape} />}
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="cursor-pointer truncate outline-none after:absolute after:-inset-2 after:rounded-xl after:transition-colors hover:after:bg-accent focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {label}
          </button>
        ) : (
          <span className="truncate">{label}</span>
        )}
      </dt>
      <dd>
        <Amount
          value={value}
          currency={currency}
          tone={hidden ? "plain" : tone}
          signed={signed}
          hidden={hidden}
        />
        {detail && <span className="text-muted-foreground"> · {detail}</span>}
      </dd>
    </div>
  );
}
