import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { HOME_PAGES } from "@aqmoney/core/lib/layout.ts";
import { homePage } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The screen the app opens on, kept on this device, as in ZenMoney's own apps.
export function HomePageField() {
  // a phone has Accounts in the Overview's place
  const phone = usePhone();
  const home = useSelector(homePage.atom);
  const titleId = useId();
  return (
    <Field orientation="horizontal" className="flex-wrap justify-between">
      <FieldTitle id={titleId}>{m.settings_home_page()}</FieldTitle>
      <SegmentedControl
        aria-labelledby={titleId}
        value={home}
        values={HOME_PAGES}
        onValueChange={homePage.set}
      >
        <ToggleGroupItem value="/overview">
          {phone ? m.accounts_title() : m.nav_overview()}
        </ToggleGroupItem>
        <ToggleGroupItem value="/transactions">{m.nav_transactions()}</ToggleGroupItem>
      </SegmentedControl>
    </Field>
  );
}
