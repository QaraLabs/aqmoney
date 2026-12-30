import { useHotkey } from "@tanstack/react-hotkeys";

import { FilterPill, FilterPillTrigger } from "#/components/filter-pill.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Expenses or income (DESIGN.md, Breakdown): the side a page shows, a pill first in its filter row.
// It always has a value, so it says it and has no ×. On a phone it is two segments over the page
// (`whole`). One key, `T`, toggles it.

const KINDS = ["expense", "income"] as const;
const labels = { expense: m.overview_expenses, income: m.overview_income };

function KindSwitch({
  kind,
  onKindChange,
  whole = false,
}: {
  kind: BreakdownKind;
  onKindChange: (kind: BreakdownKind) => void;
  /** Both sides on show across the row, as a phone has them over the page. */
  whole?: boolean;
}) {
  useHotkey(shortcuts.switchKind, () => onKindChange(kind === "expense" ? "income" : "expense"));
  if (whole) {
    return (
      <SegmentedControl
        variant="pill"
        aria-label={m.analytics_kind()}
        values={KINDS}
        value={kind}
        onValueChange={onKindChange}
        className="w-full *:flex-1"
      >
        {KINDS.map((option) => (
          <ToggleGroupItem key={option} value={option}>
            {labels[option]()}
          </ToggleGroupItem>
        ))}
      </SegmentedControl>
    );
  }
  return (
    <DropdownMenu>
      <FilterPill className="shrink-0">
        <DropdownMenuTrigger
          render={<FilterPillTrigger />}
          aria-label={`${m.analytics_kind()}: ${labels[kind]()}`}
        >
          {labels[kind]()}
        </DropdownMenuTrigger>
      </FilterPill>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={kind} onValueChange={onKindChange}>
          {KINDS.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} closeOnClick>
              {labels[option]()}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { KindSwitch };
