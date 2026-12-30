import { Stack } from "expo-router";

import { OnSheet } from "#/components/group.tsx";
import { navigationBar } from "#/components/screen.tsx";
import { useTheme } from "#/lib/theme.ts";

export const unstable_settings = { initialRouteName: "index" };

/** Settings slide up over the app, and their screens open one over another inside. */
export default function SettingsLayout() {
  const theme = useTheme();
  return (
    <OnSheet value={true}>
      <Stack
        screenOptions={{ ...navigationBar(theme), contentStyle: { backgroundColor: theme.sheet } }}
      />
    </OnSheet>
  );
}
