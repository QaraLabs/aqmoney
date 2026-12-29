import { useHotkey } from "@tanstack/react-hotkeys";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// Expenses or income (DESIGN.md, Breakdown): the side a page shows, first in its filter row and as
// tall as the pills there. One key, `T`, toggles it. The tooltip of the side that is not showing names the key, since that is
// where a press goes.

const KINDS = ["expense", "income"] as const;

function KindSwitch({
  kind,
  onKindChange,
}: {
  kind: BreakdownKind;
  onKindChange: (kind: BreakdownKind) => void;
}) {
  const caps = useShortcutCaps();
  useHotkey(shortcuts.switchKind, () => onKindChange(kind === "expense" ? "income" : "expense"));
  return (
    <SegmentedControl
      aria-label={m.analytics_kind()}
      values={KINDS}
      value={kind}
      onValueChange={onKindChange}
      size="xs"
      className="h-8 shrink-0"
    >
      <Tooltip>
        <TooltipTrigger render={<ToggleGroupItem value="expense" />}>
          {m.overview_expenses()}
        </TooltipTrigger>
        <TooltipContent>
          {m.overview_expenses()}
          {kind !== "expense" && <ShortcutKeys keys={caps(shortcuts.switchKind)} />}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<ToggleGroupItem value="income" />}>
          {m.overview_income()}
        </TooltipTrigger>
        <TooltipContent>
          {m.overview_income()}
          {kind !== "income" && <ShortcutKeys keys={caps(shortcuts.switchKind)} />}
        </TooltipContent>
      </Tooltip>
    </SegmentedControl>
  );
}

export { KindSwitch };
