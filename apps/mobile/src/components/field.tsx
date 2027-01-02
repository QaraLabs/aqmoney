import { useState } from "react";
import { TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { IconButton } from "./button.tsx";
import { CARD_RADIUS } from "./group.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

/** Under and over the field, on the line its text starts at. */
const hint = { paddingHorizontal: GUTTER };

/** A labelled line of text, with what is wrong with it or a hint under it. */
export function Field({
  label,
  error,
  end,
  children,
  ...props
}: Omit<TextInputProps, "style"> & {
  label: string;
  error?: string | undefined;
  /** Trailing controls inside the field, such as show/hide or QR scan. */
  end?: React.ReactNode;
  /** The hint. */
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 7 }}>
      <AppText size="label" tone="muted" style={hint}>
        {label}
      </AppText>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          borderRadius: CARD_RADIUS,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: error ? theme.negative : "transparent",
          backgroundColor: theme.field,
          paddingRight: end ? 4 : 0,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholderTextColor={theme.muted}
          selectionColor={theme.brand}
          maxFontSizeMultiplier={1.4}
          {...props}
          style={{
            flex: 1,
            minHeight: 46,
            paddingLeft: GUTTER,
            paddingRight: end ? 4 : GUTTER,
            fontSize: 17,
            color: theme.text,
          }}
        />
        {end}
      </View>
      {error ? (
        <AppText size="label" tone="negative" style={hint}>
          {error}
        </AppText>
      ) : (
        children && <View style={hint}>{children}</View>
      )}
    </View>
  );
}

/** A `Field` whose text is dots until the reader asks to see it. */
export function SecretField({
  show,
  hide,
  end,
  ...props
}: Omit<React.ComponentProps<typeof Field>, "secureTextEntry"> & { show: string; hide: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...props}
      textContentType="none"
      autoComplete="off"
      secureTextEntry={!shown}
      end={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {end}
          <IconButton
            name={shown ? "eye-off" : "eye"}
            label={shown ? hide : show}
            size={20}
            onPress={() => setShown(!shown)}
          />
        </View>
      }
    />
  );
}
