import { TextInput, View } from "react-native";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useTheme } from "#/lib/theme.ts";

import { IconButton } from "./button.tsx";
import { Icon } from "./icon.tsx";

export function SearchField({
  value,
  onChange,
  placeholder,
  label = placeholder,
  autoFocus = false,
  bare = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  autoFocus?: boolean;
  /** What it stands on is a field already, as the bar's glass. */
  bare?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        height: 36,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingLeft: 10,
        borderRadius: 10,
        borderCurve: "continuous",
        backgroundColor: bare ? undefined : theme.raised,
      }}
    >
      <Icon name="search" size={16} color={theme.muted} />
      <TextInput
        accessibilityLabel={label}
        accessibilityRole="search"
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        maxFontSizeMultiplier={1.3}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={theme.brand}
        style={{
          flex: 1,
          height: 36,
          fontSize: 17,
          color: theme.text,
        }}
      />
      {value !== "" && (
        <IconButton
          name="close-circle"
          size={18}
          label={m.tx_clear_search()}
          onPress={() => onChange("")}
        />
      )}
    </View>
  );
}
