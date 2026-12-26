import { PlusIcon } from "@phosphor-icons/react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

import { useNewTransaction } from "../lib/new-transaction.ts";

/** New, at the end of a screen's title row. A phone has it floating over the screen instead. */
export function NewTransactionButton() {
  const newTransaction = useNewTransaction();
  const caps = useShortcutCaps();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className="ml-2 max-sm:hidden"
            aria-label={m.transactions_new()}
            onClick={newTransaction}
          />
        }
      >
        <PlusIcon data-icon="inline-start" />
        {m.new_short()}
      </TooltipTrigger>
      <TooltipContent>
        {m.transactions_new()}
        <ShortcutKeys keys={caps(shortcuts.newTransaction)} />
      </TooltipContent>
    </Tooltip>
  );
}
