import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";

import { labs } from "@aqmoney/core/lib/device-preferences.ts";
import { LAB_SCREENS } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Group } from "./group.tsx";
import type { IconName } from "./icon.tsx";
import { SETTING_INSET, SettingRow } from "./setting-row.tsx";

/** What is still being tried, each with a screen of its own: turned on in Settings, Labs, opened from Insights. */
export const LAB: Record<
  (typeof LAB_SCREENS)[number],
  { label: () => string; about: () => string; icon: IconName }
> = {
  projections: {
    label: m.nav_projections,
    about: m.settings_labs_projections,
    icon: "trending-up",
  },
  subscriptions: {
    label: m.nav_subscriptions,
    about: m.settings_labs_subscriptions,
    icon: "repeat",
  },
  events: { label: m.nav_events, about: m.settings_labs_events, icon: "albums" },
};

/** The way to those that are on. */
export function LabScreens() {
  const router = useRouter();
  const on = useSelector(labs.atom);
  return (
    <Group inset={SETTING_INSET} style={{ paddingTop: 28 }}>
      {LAB_SCREENS.filter((lab) => on.includes(lab)).map((lab) => (
        <SettingRow
          key={lab}
          icon={LAB[lab].icon}
          label={LAB[lab].label()}
          onPress={() => router.push(`/${lab}`)}
        />
      ))}
    </Group>
  );
}
