import { useRouter } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { View } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { AppText } from "./text.tsx";

/** In place of something that is not there: an old link, or one deleted meanwhile. The screen closes. */
export function Gone() {
  const router = useRouter();
  const close = useEffectEvent(() => router.back());
  useEffect(() => close(), []);
  return null;
}

/** What is shown where there is nothing to list or edit, and what to do about it. */
export function Empty({
  icon,
  title,
  description,
  children,
}: {
  icon: IconName;
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: "center", gap: 10, paddingHorizontal: 32, paddingVertical: 64 }}>
      <Icon name={icon} size={32} color={theme.faint} />
      <AppText size="section" center>
        {title}
      </AppText>
      {description && (
        <AppText tone="muted" center>
          {description}
        </AppText>
      )}
      {children}
    </View>
  );
}
