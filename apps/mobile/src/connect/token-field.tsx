import { openBrowserAsync } from "expo-web-browser";
import { Text } from "react-native";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { SecretField } from "#/components/field.tsx";
import { AppText } from "#/components/text.tsx";

const TOKEN_PAGE = "https://zerro.app/token";

/** Where the reader pastes a ZenMoney token, and where to get one. */
export function TokenField({
  value,
  onChange,
  disabled,
  missing,
  autoFocus = false,
  onSubmit,
}: {
  value: string;
  onChange: (token: string) => void;
  disabled: boolean;
  /** It was left empty and asked for. */
  missing: boolean;
  autoFocus?: boolean;
  onSubmit: () => void;
}) {
  return (
    <SecretField
      label={m.connect_token_label()}
      show={m.connect_token_show()}
      hide={m.connect_token_hide()}
      placeholder={m.connect_token_placeholder()}
      value={value}
      onChangeText={onChange}
      editable={!disabled}
      error={missing && value.trim() === "" ? m.connect_token_required() : undefined}
      autoFocus={autoFocus}
      returnKeyType="go"
      onSubmitEditing={onSubmit}
    >
      <AppText size="label" tone="muted">
        {m.connect_token_help()}{" "}
        <Text
          accessibilityRole="link"
          onPress={() => void openBrowserAsync(TOKEN_PAGE)}
          style={{ textDecorationLine: "underline" }}
        >
          zerro.app/token
        </Text>
      </AppText>
    </SecretField>
  );
}
