import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { AccountOption } from "@aqmoney/core/transaction-editor/options.ts";

/**
 * Which currency of a joined account the money is in, under the account it belongs to. The main one is chosen with
 * the account; an account in one currency has nothing to choose and shows nothing.
 */
export function AccountCurrencies({
  option,
  onValueChange,
  className,
}: {
  option: AccountOption | undefined;
  onValueChange: (value: string) => void;
  className?: string;
}) {
  if (!option?.currencies) {
    return null;
  }
  return (
    <SegmentedControl
      variant="chip"
      size="xs"
      aria-label={m.account_currency()}
      value={option.value}
      values={option.currencies.map((side) => side.value)}
      onValueChange={onValueChange}
      className={className}
    >
      {option.currencies.map((side) => (
        <ToggleGroupItem key={side.value} value={side.value} disabled={side.taken}>
          {side.code}
        </ToggleGroupItem>
      ))}
    </SegmentedControl>
  );
}
