import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText } from "#/components/amount.tsx";
import { CategoryChip, Chip } from "#/components/glyphs.tsx";
import { Chevron, PressRow, RowText } from "#/components/row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useRegular } from "@aqmoney/core/insights/use-insights.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Everyone who is paid about once a month, the dearest first. A tap opens what was paid to one of them. */
export default function RegularSheet() {
  return <WithLedger>{(props) => <Regular {...props} />}</WithLedger>;
}

function Regular(props: ScreenProps) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const text = useMoneyText(ledger);
  const today = useToday();
  const regular = useRegular(props);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <SheetHeader
        title={m.insight_regular({ count: regular?.length ?? 0 })}
        onClose={() => router.back()}
      />
      {regular?.map(({ payee, tag, date, charged, before }) => (
        <PressRow
          key={payee}
          onPress={() =>
            router.push({
              pathname: "/spending",
              params: { payee, kind: "expense", from: shiftDate(today, -365), to: today },
            })
          }
        >
          {tag ? (
            <CategoryChip tag={tag} ledger={ledger} size={38} />
          ) : (
            <Chip size={38} color={theme.selected} ink={theme.text} icon="receipt" />
          )}
          <RowText
            title={payee}
            detail={[
              formatShortDate(date, locale),
              before && m.insight_price_was({ amount: text(before) }),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <Amount
            value={charged}
            currency={ledger.currencyOf(charged.instrument)}
            style={{ maxWidth: "42%" }}
          />
          <Chevron />
        </PressRow>
      ))}
    </ScrollView>
  );
}
