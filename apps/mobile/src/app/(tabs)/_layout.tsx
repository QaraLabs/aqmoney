import { NativeTabs } from "expo-router/unstable-native-tabs";
import { View } from "react-native";

import { Dock } from "#/components/dock.tsx";

/** The system keeps the tabs' screens; the bar over them is the app's own, with the add button beside it. */
export default function TabsLayout() {
  return (
    <View style={{ flex: 1 }}>
      <NativeTabs hidden>
        <NativeTabs.Trigger name="(accounts)" />
        <NativeTabs.Trigger name="budget" />
        <NativeTabs.Trigger name="analytics" />
        <NativeTabs.Trigger name="net-worth" />
      </NativeTabs>
      <Dock />
    </View>
  );
}
