import { useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { projection } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { daysOfLiving, lengthOfDays } from "@aqmoney/core/lib/runway.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useMoneyText } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { RunwayBars } from "#/components/runway.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { BigAmount, TypingProvider, useTyping } from "#/editor/amount-field.tsx";
import { CurrencyCode } from "#/editor/form-sheet.tsx";
import { Keypad } from "#/editor/keypad.tsx";
import { FormError, SumOf } from "#/editor/rows.tsx";
import { useRunway } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { refused, succeeded, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** How long the money lasts with nothing coming in, at the median cost of a month or one the reader puts there. */
export default function RunwaySheet() {
  return <WithLedger>{(props) => <Runway {...props} />}</WithLedger>;
}

function Runway(props: ScreenProps) {
  const runway = useRunway(props);
  return runway && <Form runway={runway} ledger={props.ledger} />;
}

function Form({
  runway: { held, median, living },
  ledger,
}: Pick<ScreenProps, "ledger"> & { runway: NonNullable<ReturnType<typeof useRunway>> }) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const today = useToday();
  const money = useMoneyText(ledger);
  const typing = useTyping("amount");
  const [initial] = useState(() => amountInputText(living.units, locale));
  const usual = amountInputText(median.units, locale);
  const [text, setText] = useState(initial);
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = text !== initial;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);
  const [wrong, setWrong] = useState(false);
  const typed = evaluateAmount(text);
  const cost = typed !== null && typed > 0 ? { ...median, units: typed } : null;
  // what is above stays while the amount is being typed anew
  const [last, setLast] = useState(living);
  if (cost && cost.units !== last.units) {
    setLast(cost);
  }
  const days = daysOfLiving(held, last);
  const change = (next: string) => {
    setWrong(false);
    setText(next);
  };
  const submit = () => {
    // with nothing typed, back to the median
    if (!cost && text.trim() !== "") {
      refused();
      return setWrong(true);
    }
    projection.set({
      ...projection.atom.get(),
      // the median goes on following the past year
      living: cost && cost.units !== median.units ? cost : null,
    });
    succeeded();
    router.back();
  };
  return (
    <TypingProvider value={typing.context}>
      <View collapsable={false} style={{ backgroundColor: theme.sheet }}>
        <View>
          <SheetHeader title={m.projection_runway()} onClose={() => router.back()} />
        </View>
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20, gap: 14 }}>
          <View style={{ alignItems: "center", gap: 2 }}>
            <AppText size="display" center numberOfLines={1} adjustsFontSizeToFit>
              {lengthOfDays(days)}
            </AppText>
            <AppText size="sub" tone="muted" center numberOfLines={2}>
              {m.projection_runway_until({
                date: formatShortDate(shiftDate(today, days), locale),
                amount: money(last),
              })}
            </AppText>
          </View>
          <RunwayBars days={days} />
        </View>
        <AppText size="label" tone="muted" center>
          {m.projection_runway_cost()}
        </AppText>
        <BigAmount label={m.projection_runway_cost()} value={text} onChange={change}>
          <CurrencyCode>{ledger.currencyOf(median.instrument).shortTitle}</CurrencyCode>
        </BigAmount>
        <View style={{ minHeight: 28, paddingHorizontal: 16 }}>
          {wrong ? (
            <FormError>{m.editor_problem_amount_invalid()}</FormError>
          ) : (
            <SumOf text={text} instrument={median.instrument} ledger={ledger} />
          )}
        </View>
        <View style={{ alignItems: "center", paddingBottom: 14 }}>
          <Button
            small
            variant="secondary"
            onPress={() => {
              tick();
              change(usual);
            }}
          >
            {m.spending_median({ amount: money(median) })}
          </Button>
        </View>
        <Keypad onKey={typing.press} />
        <View
          style={{
            backgroundColor: theme.keyboard,
            paddingHorizontal: 6,
            paddingTop: 4,
            paddingBottom: 6,
          }}
        >
          <Button onPress={submit}>{m.editor_save()}</Button>
        </View>
      </View>
    </TypingProvider>
  );
}
