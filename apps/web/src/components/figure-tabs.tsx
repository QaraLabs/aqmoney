import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

import { Amount } from "#/components/money/amount.tsx";
import type { AmountProps } from "#/components/money/amount.tsx";

// Two figures of one size that are also the switch between the sides they name (DESIGN.md, Phones, Budget): the
// one that is on stands on a fill, the other steps back.
//
//   <FigureTabs aria-label="Expenses or income" values={["income", "expense"]} value={kind} onValueChange={…}>
//     <FigureTab value="income" label="Income" amount={…} currency={…} tone="income" detail="+3% vs Nov" />
//     <FigureTab value="expense" label="Expenses" amount={…} currency={…} />
//   </FigureTabs>

function FigureTabs<Value extends string>({
  value,
  values,
  onValueChange,
  longest,
  ...props
}: Omit<ToggleGroup.Props, "value" | "values" | "onValueChange" | "className" | "style"> & {
  value: Value;
  values: ReadonlyArray<Value>;
  onValueChange: (value: Value) => void;
  /** How many characters the longest amount has: a long one makes both smaller, so they stay of one size. */
  longest: number;
}) {
  const style: React.CSSProperties & Record<"--chars", number> = { "--chars": longest };
  return (
    <div className="@container/figures" style={style}>
      <ToggleGroup
        data-slot="figure-tabs"
        value={[value]}
        onValueChange={(next) => {
          // pressing the one that is on would leave none
          const picked = values.find((option) => next.includes(option));
          if (picked !== undefined) {
            onValueChange(picked);
          }
        }}
        className="grid grid-cols-2 gap-2"
        {...props}
      />
    </div>
  );
}

function FigureTab({
  value,
  label,
  amount,
  currency,
  tone,
  detail,
}: Pick<AmountProps, "currency" | "tone"> & {
  value: string;
  label: string;
  amount: AmountProps["value"];
  /** Under the amount. */
  detail?: string | undefined;
}) {
  return (
    <Toggle
      data-slot="figure-tab"
      value={value}
      className="group/figure flex min-w-0 flex-col items-start rounded-2xl px-2.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-60 data-pressed:bg-surface-raised"
    >
      <span className="max-w-full truncate type-label font-normal text-muted-foreground group-data-pressed/figure:text-foreground">
        {label}
      </span>
      <span className="type-figure opacity-60 group-data-pressed/figure:opacity-100">
        <Amount value={amount} currency={currency} tone={tone} size="inherit" whole />
      </span>
      {/* the line keeps its place with nothing to say, so what is under it does too */}
      <span className="max-w-full truncate text-xs/4.5 text-muted-foreground">
        {detail ?? "\u00a0"}
      </span>
    </Toggle>
  );
}

export { FigureTabs, FigureTab };
