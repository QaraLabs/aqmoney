import { useRef } from "react";
import { Keyboard, ScrollView, TextInput, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, CONTROL, RoundButton } from "#/components/button.tsx";
import { AppText } from "#/components/text.tsx";
import { useTheme } from "#/lib/theme.ts";

import { AMOUNT, TypingProvider } from "./amount-field.tsx";
import type { useTyping } from "./amount-field.tsx";
import { BigAmount } from "./big-amount.tsx";
import { Keypad } from "./keypad.tsx";

/** What stays in sight under the row that is typed into. */
const UNDER = 32;

/**
 * The sheet a transaction and a plan are entered on: the kind at the top, the amount, the rows, then the keypad and
 * Save under the thumb. Scrolling the rows puts the keypad away, as it does the system's; a tap on an amount brings it
 * back.
 */
export function FormSheet({
  title,
  kinds,
  menu,
  amount,
  typing,
  onClose,
  onSave,
  children,
}: {
  /** Said only where the form does not say itself what it edits. */
  title?: string;
  kinds: React.ReactNode;
  /** What else can be done, as a button in the corner. */
  menu?: React.ReactNode;
  amount: React.ComponentProps<typeof BigAmount>;
  typing: ReturnType<typeof useTyping>;
  onClose: () => void;
  onSave: () => void;
  children: React.ReactNode;
}) {
  const scroll = useRef<ScrollView>(null);
  const rows = useRef<View>(null);
  /** The keypad came up over the rows: the one it types into moves out from under it. */
  const uncover = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const input = TextInput.State.currentlyFocusedInput();
    if (rows.current && input && typing.typing !== null && typing.typing !== AMOUNT) {
      input.measureLayout(rows.current, (_x, y, _width, height) => {
        const below = y + height + UNDER - layout.height;
        if (below > 0) {
          scroll.current?.scrollTo({ y: below });
        }
      });
    }
  };
  return (
    <TypingProvider value={typing.context}>
      <View style={{ gap: 14, paddingHorizontal: 16, paddingTop: 16 }}>
        <View style={{ minHeight: CONTROL, flexDirection: "row", alignItems: "center", gap: 12 }}>
          {/* a title stands in the middle of the sheet, whatever is beside it */}
          {menu ?? (title && <View style={{ width: CONTROL }} />)}
          <View style={{ flex: 1 }}>
            {title ? (
              <AppText size="title" weight="semibold" accessibilityRole="header" center fit>
                {title}
              </AppText>
            ) : (
              kinds
            )}
          </View>
          <RoundButton name="close" label={m.close()} onPress={onClose} />
        </View>
        {title && kinds}
      </View>

      <View style={{ paddingTop: 14, paddingBottom: 10 }}>
        <BigAmount {...amount} />
      </View>

      <ScrollView
        ref={scroll}
        onLayout={uncover}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        onScrollBeginDrag={() => hideKeys(typing)}
      >
        <View ref={rows} collapsable={false} style={{ gap: 14, paddingBottom: 14 }}>
          {children}
        </View>
      </ScrollView>

      <SaveBar typing={typing} onSave={onSave}>
        {m.editor_save()}
      </SaveBar>
    </TypingProvider>
  );
}

/** Puts the keypad away, as a scroll does the system's. */
export function hideKeys({ typing, setTyping }: ReturnType<typeof useTyping>) {
  if (typing !== null) {
    Keyboard.dismiss();
    setTyping(null);
  }
}

/** The foot of a form: the keypad while an amount is typed, and what finishes the form. */
export function SaveBar({
  typing,
  onSave,
  children,
}: {
  typing: ReturnType<typeof useTyping>;
  onSave: () => void;
  children: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keys = typing.typing !== null;
  return (
    <View style={{ backgroundColor: keys ? theme.keyboard : theme.sheet }}>
      {keys && <Keypad onKey={typing.press} />}
      <View
        style={{
          paddingHorizontal: keys ? 6 : 16,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 6),
        }}
      >
        <Button onPress={onSave}>{children}</Button>
      </View>
    </View>
  );
}
