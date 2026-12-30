import { Keyboard, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, RoundButton } from "#/components/button.tsx";
import { AppText } from "#/components/text.tsx";
import { useTheme } from "#/lib/theme.ts";

import { BigAmount, TypingProvider } from "./amount-field.tsx";
import type { useTyping } from "./amount-field.tsx";
import { Keypad } from "./keypad.tsx";
import { FormError, SumOf } from "./rows.tsx";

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
  disabled,
  onClose,
  onSave,
  children,
}: {
  /** Said only where the form does not say itself what it edits. */
  title?: string;
  kinds: React.ReactNode;
  /** What else can be done, as a button in the corner. */
  menu?: React.ReactNode;
  amount: {
    label: string;
    value: string;
    instrument: InstrumentId;
    ledger: Ledger;
    error: string | undefined;
    autoFocus: boolean;
    currency: React.ReactNode;
    onChange: (text: string) => void;
  };
  typing: ReturnType<typeof useTyping>;
  disabled: boolean;
  onClose: () => void;
  onSave: () => void;
  children: React.ReactNode;
}) {
  return (
    <TypingProvider value={typing.context}>
      <View style={{ gap: 14, paddingHorizontal: 16, paddingTop: 16 }}>
        <View style={{ minHeight: 32, flexDirection: "row", alignItems: "center", gap: 12 }}>
          {/* a title stands in the middle of the sheet, whatever is beside it */}
          {menu ?? (title && <View style={{ width: 32 }} />)}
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
        <BigAmount
          label={amount.label}
          value={amount.value}
          onChange={amount.onChange}
          autoFocus={amount.autoFocus}
        >
          {amount.currency}
        </BigAmount>
        <View style={{ minHeight: 20, paddingHorizontal: 16 }}>
          {amount.error ? (
            <FormError>{amount.error}</FormError>
          ) : (
            <SumOf text={amount.value} instrument={amount.instrument} ledger={amount.ledger} />
          )}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        onScrollBeginDrag={() => hideKeys(typing)}
        contentContainerStyle={{ gap: 14, paddingBottom: 14 }}
      >
        {children}
      </ScrollView>

      <SaveBar typing={typing} disabled={disabled} onSave={onSave}>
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
  disabled = false,
  onSave,
  children,
}: {
  typing: ReturnType<typeof useTyping>;
  disabled?: boolean;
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
        <Button disabled={disabled} onPress={onSave}>
          {children}
        </Button>
      </View>
    </View>
  );
}

/** The currency beside the amount. */
export function CurrencyCode({ children }: { children: string }) {
  return (
    <AppText tone="muted" maxFontSizeMultiplier={1.2} style={{ fontSize: 26, lineHeight: 34 }}>
      {children}
    </AppText>
  );
}
