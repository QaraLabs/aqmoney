import { useState } from "react";
import { IoOptionsOutline } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * A phone's filters wait behind one button in the screen's header, which brings the bar out under it
 * and is marked while any filter is on. Elsewhere the bar is always there. `on` is how many filters
 * the screen does not say in another way.
 */
export function useFiltersToggle(on: number) {
  const phone = usePhone();
  // a link that comes with filters shows them
  const [open, setOpen] = useState(on > 0);
  return {
    shown: !phone || open,
    toggle: phone && (
      <Button
        variant="ghost"
        size="icon-header"
        className="relative"
        aria-label={m.filter_bar()}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <IoOptionsOutline />
        {on > 0 && (
          <span aria-hidden className="absolute top-2 right-2 size-2.5 rounded-full bg-brand" />
        )}
      </Button>
    ),
  };
}
