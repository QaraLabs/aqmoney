import { IoOptions } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { analyticsExclusions } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Filters } from "../lib/use-filters.ts";

const forget = () => analyticsExclusions.set({ accounts: [], categories: [] });

// Reports once left out accounts and categories kept on this device, which neither the screen nor
// its link showed. They are filters in the URL now. A reader who had set some is told once, and can
// open them as filters; either answer deletes the stored list, so it is never asked again.
export function SavedExclusions({ filters }: { filters: Filters }) {
  const { accounts, categories } = useSelector(analyticsExclusions.atom);
  if (accounts.length + categories.length === 0) {
    return null;
  }
  return (
    <Alert>
      <IoOptions />
      <AlertTitle>{m.saved_exclusions_title()}</AlertTitle>
      <AlertDescription>{m.saved_exclusions_description()}</AlertDescription>
      <div className="col-start-2 mt-2 flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={forget}>
          {m.saved_exclusions_dismiss()}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            filters.change({
              excludeAccounts: accounts.length ? accounts : undefined,
              excludeCategories: categories.length ? categories : undefined,
            });
            forget();
          }}
        >
          {m.saved_exclusions_apply()}
        </Button>
      </div>
    </Alert>
  );
}
