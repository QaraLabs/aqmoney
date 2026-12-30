import { Modal, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useTheme } from "#/lib/theme.ts";

import { CONTROL, RoundButton } from "./button.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

/** A sheet's head: what it is, what else it does, and the way out. */
export function SheetHeader({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={{
        minHeight: CONTROL,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: GUTTER,
        paddingTop: 16,
        paddingBottom: 14,
      }}
    >
      {/* the title stands in the middle, whatever is beside it */}
      {children || <View style={{ width: CONTROL }} />}
      <AppText
        size="title"
        weight="semibold"
        accessibilityRole="header"
        center
        numberOfLines={2}
        style={{ flex: 1 }}
      >
        {title}
      </AppText>
      <RoundButton name="close" label={m.close()} onPress={onClose} />
    </View>
  );
}

/** A choice made over a form: it slides up, and a pull down puts it away. */
export function PickerSheet({
  open,
  title,
  onClose,
  header,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <SafeAreaProvider style={{ backgroundColor: theme.sheet }}>
        <SheetHeader title={title} onClose={onClose}>
          {header}
        </SheetHeader>
        {children}
      </SafeAreaProvider>
    </Modal>
  );
}
