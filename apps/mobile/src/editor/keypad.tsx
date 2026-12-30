import { Pressable, View } from "react-native";

import { OPERATORS } from "@aqmoney/core/lib/keypad.ts";
import type { KeypadKey } from "@aqmoney/core/lib/keypad.ts";
import { decimalMark } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Icon } from "#/components/icon.tsx";
import { AppText } from "#/components/text.tsx";
import { tap, tick } from "#/lib/haptics.ts";
import { GLASS, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

const GAP = 6;

/**
 * The amount's own keys: the system's number pad, with arithmetic down its side, as in Calculator, and the reader's
 * decimal mark. It stands under the fields where the system's keyboard would cover them.
 */
export function Keypad({
  onKey,
  height = 47,
}: {
  onKey: (key: KeypadKey) => void;
  height?: number;
}) {
  const locale = useLocale();
  const theme = useTheme();
  const mark = decimalMark(locale);
  const key = (
    label: string | ((color: string) => React.ReactElement),
    pressed: KeypadKey,
    { name, onLongPress }: { name?: string; onLongPress?: () => void } = {},
  ) => {
    const digit = pressed.type === "digit" || pressed.type === "decimal";
    return (
      <Pressable
        key={name ?? String(label)}
        accessibilityRole="keyboardkey"
        accessibilityLabel={name}
        onPressIn={() => {
          tick();
          onKey(pressed);
        }}
        onLongPress={onLongPress}
        style={({ pressed: down }) => ({
          flex: pressed.type === "operator" ? 0.72 : 1,
          height,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: GLASS ? 12 : 5,
          borderCurve: "continuous",
          // a key held down takes the other kind's colour, as on the system's keyboard
          backgroundColor: digit !== down ? theme.key : theme.keyDark,
          boxShadow: theme.dark ? "0 1px 0 #00000059" : "0 1px 0 #0000004d",
        })}
      >
        {typeof label === "string" ? (
          <AppText
            allowFontScaling={false}
            style={{ fontSize: pressed.type === "operator" ? 23 : 25, lineHeight: 30 }}
          >
            {label}
          </AppText>
        ) : (
          label(theme.text)
        )}
      </Pressable>
    );
  };
  const row = (keys: ReadonlyArray<React.ReactElement>, index: number) => {
    const operator = OPERATORS.toReversed()[index];
    return (
      <View key={index} style={{ flexDirection: "row", gap: GAP }}>
        {keys}
        {operator && key(operator, { type: "operator", operator })}
      </View>
    );
  };
  const digits = (...all: ReadonlyArray<string>) =>
    all.map((digit) => key(digit, { type: "digit", digit }));
  return (
    <View
      accessibilityLabel={m.keypad_label()}
      style={{ backgroundColor: theme.keyboard, padding: GAP, gap: GAP + 1 }}
    >
      {[
        digits("1", "2", "3"),
        digits("4", "5", "6"),
        digits("7", "8", "9"),
        [
          key(mark, { type: "decimal", mark }),
          key("0", { type: "digit", digit: "0" }),
          key(
            (color) => <Icon name="backspace-outline" size={24} color={color} />,
            { type: "back" },
            {
              name: m.keypad_delete(),
              onLongPress: () => {
                tap();
                onKey({ type: "clear" });
              },
            },
          ),
        ],
      ].map(row)}
    </View>
  );
}
