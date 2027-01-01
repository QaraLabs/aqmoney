import { IoAdd } from "react-icons/io5";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useNewTransaction } from "../lib/new-transaction.ts";

/** New, at the end of a screen's title row. A phone has it in the middle of its bar instead. */
export function NewTransactionButton() {
  const newTransaction = useNewTransaction();
  const caps = useShortcutCaps();
  // a phone has it in its bar
  if (usePhone()) {
    return null;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button className="ml-2" aria-label={m.transactions_new()} onClick={newTransaction} />
        }
      >
        <IoAdd data-icon="inline-start" />
        {m.new_short()}
      </TooltipTrigger>
      <TooltipContent>
        {m.transactions_new()}
        <ShortcutKeys keys={caps(shortcuts.newTransaction)} />
      </TooltipContent>
    </Tooltip>
  );
}
