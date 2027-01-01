import { useSelector } from "@tanstack/react-store";
import { ScrollView } from "react-native";

import { labs, setLab } from "@aqmoney/core/lib/device-preferences.ts";
import { LAB_SCREENS } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Group } from "#/components/group.tsx";
import { LAB } from "#/components/labs.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SwitchRow } from "#/components/setting-row.tsx";
import { useLocale } from "#/lib/use-locale.ts";

/** The experimental screens, off until asked for. */
export default function Labs() {
  useLocale();
  const on = useSelector(labs.atom);
  return (
    <StackScreen title={m.settings_labs()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 24, paddingTop: 12 }}
      >
        {LAB_SCREENS.map((lab) => (
          <Group key={lab} note={LAB[lab].about()}>
            <SwitchRow
              label={LAB[lab].label()}
              value={on.includes(lab)}
              onChange={(next) => setLab(lab, next)}
            />
          </Group>
        ))}
      </ScrollView>
    </StackScreen>
  );
}
