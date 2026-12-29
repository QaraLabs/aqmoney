import { useHotkey } from "@tanstack/react-hotkeys";

import { FilterPill, FilterPillTrigger } from "#/components/filter-pill.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// Expenses or income (DESIGN.md, Breakdown): the side a page shows, a pill first in its filter row.
// It always has a value, so it says it and has no ×. One key, `T`, toggles it.

const KINDS = ["expense", "income"] as const;
const labels = { expense: m.overview_expenses, income: m.overview_income };

function KindSwitch({
  kind,
  onKindChange,
}: {
  kind: BreakdownKind;
  onKindChange: (kind: BreakdownKind) => void;
}) {
  useHotkey(shortcuts.switchKind, () => onKindChange(kind === "expense" ? "income" : "expense"));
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
