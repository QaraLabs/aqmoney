import { ToggleGroup } from "#/components/ui/toggle-group.tsx";

// One choice out of a few, always set: periods (1M 3M YTD 1Y All), view switches, the theme
// (DESIGN.md, Segmented control). An outlined pill of joined segments, the chosen one on the
// `selected` fill. It is one control tall (`h-control`), outline included, like every control it
// sits beside. ToggleGroup on its own lets a press clear the selection and speaks in arrays; this
// holds exactly one value. Its options are plain `ToggleGroupItem`s.

interface SegmentedControlProps<Value extends string> extends Omit<
  React.ComponentProps<typeof ToggleGroup>,
  "value" | "defaultValue" | "onValueChange" | "multiple" | "variant" | "spacing"
> {
  value: Value;
  onValueChange: (value: Value) => void;
  /** The options' values, so a picked value is known to be one of them. */
  values: ReadonlyArray<Value>;
  /** `pill`: a rounded track with the chosen option cut out of it, the head of a phone's form. `chip`: separate round
   *  pills, beside or in place of other chips. */
  variant?: "outline" | "pill" | "chip";
}

function SegmentedControl<Value extends string>({
  value,
  onValueChange,
  values,
  size = "default",
  variant = "outline",
  ...props
}: SegmentedControlProps<Value>) {
  return (
    <ToggleGroup
      variant={variant}
      spacing={{ outline: 0, pill: 1, chip: 2 }[variant]}
      size={size}
      value={[value]}
      onValueChange={(next) => {
        // Pressing the selected item would empty the group: keep the current value instead.
        const picked = values.find((option) => next.includes(option));
        if (picked !== undefined) {
          onValueChange(picked);
        }
      }}
      {...props}
    />
  );
}

export { SegmentedControl };
export type { SegmentedControlProps };
