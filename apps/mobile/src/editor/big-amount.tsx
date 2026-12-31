import { Pressable, Text, View } from "react-native";
import type { TextStyle } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { evaluateAmount } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount } from "#/components/amount.tsx";
import { Icon } from "#/components/icon.tsx";
import { AppText, weights } from "#/components/text.tsx";
import { useTheme } from "#/lib/theme.ts";

import { AMOUNT, AmountInput } from "./amount-field.tsx";
import { FormError } from "./rows.tsx";

const isSum = (text: string) => /[+\-−*/×÷()]/.test(text.trim().replace(/^[-−]/, ""));

/**
 * The amount across the form, alone in the middle, so nothing beside it moves it. It gets smaller as it gets longer,
 * and never wraps. The line under it has the currency, what a typed sum comes to, or what is wrong, and is always as
 * tall.
 */
export function BigAmount({
  label,
  value,
  instrument,
  ledger,
  error,
  autoFocus = true,
  onChange,
  onCurrency,
  children,
}: {
  label: string;
  value: string;
  instrument: InstrumentId;
  ledger: Ledger;
  error?: string | undefined;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  /** Opens the choice of another currency, where there is one. */
  onCurrency?: (() => void) | undefined;
  /** After the currency. */
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  const size = value.length <= 9 ? 52 : Math.max(24, 52 * (9 / value.length) ** 0.9);
  const figure: TextStyle = {
    fontWeight: weights.semibold,
    fontSize: size,
    fontVariant: ["tabular-nums"],
  };
  const currency = ledger.currencyOf(instrument);
  const units = isSum(value) ? evaluateAmount(value) : null;
  return (
    <View style={{ paddingHorizontal: 16 }}>
      <View style={{ height: 64, justifyContent: "center", alignItems: "center" }}>
        {/* the same text gives the field its width: a field on its own is drawn a key behind */}
        <View style={{ maxWidth: "100%" }}>
          <Text
            aria-hidden
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[figure, { opacity: 0, paddingHorizontal: 4 }]}
          >
            {value || "0"}
          </Text>
          <AmountInput
            id={AMOUNT}
            label={label}
            value={value}
            onChange={onChange}
            autoFocus={autoFocus}
            box={{ position: "absolute", inset: 0 }}
            style={{ ...figure, flex: 1, textAlign: "right" }}
          />
        </View>
      </View>
      <View
        style={{
          minHeight: 28,
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "center",
          gap: 10,
        }}
      >
        {error ? (
          <FormError>{error}</FormError>
        ) : (
          <>
            <Pressable
              disabled={!onCurrency}
              accessibilityRole={onCurrency && "button"}
              accessibilityLabel={
                onCurrency && m.editor_currency_current({ currency: currency.shortTitle })
              }
              onPress={onCurrency}
              hitSlop={12}
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: 4,
                opacity: pressed ? 0.5 : 1,
              })}
            >
              {units === null ? (
                <AppText size="sub" tone="muted">
                  {currency.shortTitle}
                </AppText>
              ) : (
                <>
                  <AppText size="sub" tone="muted">
                    =
                  </AppText>
                  <Amount
                    value={{ units, instrument }}
                    currency={currency}
                    size="sub"
                    tone="muted"
                  />
                </>
              )}
              {onCurrency && (
                // beside the text without moving it from the middle
                <View
                  style={{
                    position: "absolute",
                    left: "100%",
                    top: 0,
                    bottom: 0,
                    marginLeft: 5,
                    justifyContent: "center",
                  }}
                >
                  <Icon name="chevron-down" size={11} weight="bold" color={theme.muted} />
                </View>
              )}
            </Pressable>
            {children}
          </>
        )}
      </View>
    </View>
  );
}
