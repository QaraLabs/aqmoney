import { Pressable, Text, View } from "react-native";
import type { TextStyle } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { evaluateAmount } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import type { CurrencyOption } from "@aqmoney/core/transaction-editor/options.ts";

import { Amount } from "#/components/amount.tsx";
import { AppText, weights } from "#/components/text.tsx";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { AMOUNT, AmountInput } from "./amount-field.tsx";
import { FormError } from "./rows.tsx";

const isSum = (text: string) => /[+\-−*/×÷()]/.test(text.trim().replace(/^[-−]/, ""));

/**
 * The amount across the form, alone in the middle, so nothing beside it moves it. It gets smaller as it gets longer,
 * and never wraps. The line under it has the currency where it is not the usual one, what a typed sum comes to, or what
 * is wrong, and is always as tall.
 */
export function BigAmount({
  label,
  value,
  instrument,
  ledger,
  error,
  autoFocus = true,
  onChange,
  currencies,
  children,
}: {
  label: string;
  value: string;
  instrument: InstrumentId;
  ledger: Ledger;
  error?: string | undefined;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  /** The account's own currencies, where it holds several: one is chosen here. */
  currencies?:
    | {
        readonly value: string;
        readonly options: ReadonlyArray<CurrencyOption>;
        readonly onChange: (value: string) => void;
      }
    | undefined;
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
            label={`${label}, ${currency.shortTitle}`}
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
          alignItems: currencies ? "center" : "flex-start",
          justifyContent: "center",
          gap: currencies ? 6 : 10,
        }}
      >
        {error ? (
          <FormError>{error}</FormError>
        ) : (
          <>
            {currencies?.options.map(({ value: id, code, taken }) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: id === currencies.value, disabled: taken }}
                disabled={taken}
                onPress={() => {
                  tick();
                  currencies.onChange(id);
                }}
                hitSlop={{ top: 8, bottom: 8 }}
                style={{
                  height: 28,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  borderRadius: 14,
                  opacity: taken ? 0.4 : 1,
                  backgroundColor: id === currencies.value ? theme.primary : theme.raised,
                }}
              >
                <AppText
                  size="label"
                  weight="medium"
                  tone={id === currencies.value ? "onPrimary" : "text"}
                >
                  {code}
                </AppText>
              </Pressable>
            ))}
            {units !== null ? (
              <View style={{ flexDirection: "row", gap: 4 }}>
                <AppText size="sub" tone="muted">
                  =
                </AppText>
                <Amount value={{ units, instrument }} currency={currency} size="sub" tone="muted" />
              </View>
            ) : (
              // said only where it is not the reader's usual one
              !currencies &&
              instrument !== ledger.currency && (
                <AppText size="sub" tone="muted">
                  {currency.shortTitle}
                </AppText>
              )
            )}
            {children}
          </>
        )}
      </View>
    </View>
  );
}
