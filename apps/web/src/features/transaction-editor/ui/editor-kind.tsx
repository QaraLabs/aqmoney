import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { m } from "#/shared/i18n/messages.js";

import { isDebtKind, type EditorKind } from "../lib/draft.ts";

export const kindLabel: Record<EditorKind, () => string> = {
  expense: m.editor_expense,
  income: m.editor_income,
  transfer: m.editor_transfer,
  lent: m.editor_lent,
  borrowed: m.editor_borrowed,
};

const DEBT_SIDES = ["lent", "borrowed"] as const;

// The editor's head is the kind of transaction, one press away: Expense, Income, Transfer, and
// Debt when there is a debt account to write to. Debt stands for both of ZenMoney's debts; which
// one is `EditorDebtSide`, over the amount.
export function EditorKind({
  value,
  kinds,
  onValueChange,
  variant,
  className,
}: {
  value: EditorKind;
  kinds: readonly EditorKind[];
  onValueChange: (kind: EditorKind) => void;
  variant?: "outline" | "pill";
  className?: string;
}) {
  const segments = kinds.filter((kind) => !isDebtKind(kind));
  // the Debt segment opens on the first debt offered and stays pressed on either
  const debt = kinds.find(isDebtKind);
  const shown = isDebtKind(value) ? value : debt;
  return (
    <SegmentedControl
      aria-label={m.editor_kind()}
      value={value}
      values={shown ? [...segments, shown] : segments}
      onValueChange={onValueChange}
      variant={variant}
      className={className}
    >
      {segments.map((kind) => (
        <ToggleGroupItem key={kind} value={kind} className="min-w-0 flex-1">
          {kindLabel[kind]()}
        </ToggleGroupItem>
      ))}
      {shown && (
        <ToggleGroupItem value={shown} className="min-w-0 flex-1">
          {m.editor_debt()}
        </ToggleGroupItem>
      )}
    </SegmentedControl>
  );
}

/** Which way a debt goes: lent to the person, or borrowed from them. */
export function EditorDebtSide({
  value,
  onValueChange,
  className,
}: {
  value: "lent" | "borrowed";
  onValueChange: (kind: EditorKind) => void;
  className?: string;
}) {
  return (
    <SegmentedControl
      aria-label={m.editor_debt()}
      size="sm"
      value={value}
      values={DEBT_SIDES}
      onValueChange={onValueChange}
      className={className}
    >
      {DEBT_SIDES.map((side) => (
        <ToggleGroupItem key={side} value={side}>
          {kindLabel[side]()}
        </ToggleGroupItem>
      ))}
    </SegmentedControl>
  );
}
