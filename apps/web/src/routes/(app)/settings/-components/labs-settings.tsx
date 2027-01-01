import { useSelector } from "@tanstack/react-store";

import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { labs, setLab } from "@aqmoney/core/lib/device-preferences.ts";
import { LAB_SCREENS, LABS } from "@aqmoney/core/lib/layout.ts";
import type { Lab } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const texts: Record<Lab, { label: () => string; description: () => string }> = {
  glass: { label: m.settings_glass, description: m.settings_labs_glass },
  subscriptions: { label: m.nav_subscriptions, description: m.settings_labs_subscriptions },
  events: { label: m.nav_events, description: m.settings_labs_events },
  projections: { label: m.nav_projections, description: m.settings_labs_projections },
};

/** What is experimental, each off until its switch turns it on: a look, and screens that join the menu. */
export function LabsSettings() {
  const on = useSelector(labs.atom);
  // a phone always has the glass look
  const offered = usePhone() ? LAB_SCREENS : LABS;
  return (
    <Card>
      <CardContent>
        <FieldGroup className="gap-5">
          {offered.map((lab) => (
            <Field key={lab} orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`lab-${lab}`}>{texts[lab].label()}</FieldLabel>
                <FieldDescription id={`lab-${lab}-description`}>
                  {texts[lab].description()}
                </FieldDescription>
              </FieldContent>
              <Switch
                id={`lab-${lab}`}
                aria-describedby={`lab-${lab}-description`}
                checked={on.includes(lab)}
                onCheckedChange={(checked) => setLab(lab, checked)}
              />
            </Field>
          ))}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
