import { useRouter } from "expo-router";
import { View } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { capitalize } from "@aqmoney/core/lib/format-date.ts";
import { shownAmount } from "@aqmoney/core/lib/ledger.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { NO_FILTERS } from "@aqmoney/core/lib/transaction-filters.ts";
import { dayAway } from "@aqmoney/core/schedule/agenda.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { transactionParts } from "@aqmoney/core/transaction-row/parts.ts";

import { useAgenda } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Amount } from "./amount.tsx";
import { Chip } from "./glyphs.tsx";
import { Group } from "./group.tsx";
import { PressRow, RowText } from "./row.tsx";
import { AppText } from "./text.tsx";

/** As wide as a transaction's icon, so that the card's text and amount stand in line with the list under it. */
const PAGE = 38;

/** A day as a page of a calendar, which tells a plan from the transactions under it. */
function DayPage({ date }: { date: string }) {
  const theme = useTheme();
  const locale = useLocale();
  const day = dateOf(date);
  return (
    <View
      style={{
        width: PAGE,
        height: 42,
        borderRadius: 10,
        borderCurve: "continuous",
        backgroundColor: theme.selected,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <AppText size="caption" tone="muted" fit style={{ fontSize: 11, lineHeight: 13 }}>
        {new Intl.DateTimeFormat(locale, { month: "short" }).format(day).replace(".", "")}
      </AppText>
      <AppText weight="semibold" figures fit style={{ lineHeight: 21 }}>
        {day.getDate()}
      </AppText>
    </View>
  );
}

/**
 * The way to the schedule: what is planned next, when and how much, and how many were missed, said once in grey. Nothing
 * planned, nothing to show.
 */
export function ScheduleCard({ ledger }: Pick<ScreenProps, "ledger">) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const today = useToday();
  // all of it, whatever the list under it is narrowed to
  const agenda = useAgenda(ledger, NO_FILTERS);
  if (!agenda || agenda.markers.size === 0) {
    return null;
  }
  const missed = agenda.missed.length > 0 && m.plan_missed_count({ count: agenda.missed.length });
  const next = agenda.days[0]?.transactions[0];
  const parts = next && transactionParts(next, ledger);
  const amount = next && parts && shownAmount(next, parts.movement);
  const away = next && dayAway(next.date, today, locale);
  return (
    <View style={{ paddingTop: 14 }}>
      <Group>
        <PressRow
          accessibilityHint={m.nav_schedule()}
          onPress={() => router.push("/schedule")}
          style={{ minHeight: 64 }}
        >
          {next && parts && amount ? (
            <>
              <DayPage date={next.date} />
              {/* the amount stands on the name's line, which leaves the words under it the whole width */}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
                  <AppText numberOfLines={1} style={{ flex: 1 }}>
                    {parts.movement === "expense" || parts.movement === "income"
                      ? parts.label
                      : (parts.payee ?? parts.account)}
                  </AppText>
                  <Amount
                    value={amount}
                    currency={ledger.currencyOf(amount.instrument)}
                    tone={parts.movement === "income" ? "income" : "text"}
                  />
                </View>
                <AppText size="sub" tone="muted" numberOfLines={1}>
                  {[away ? capitalize(away, locale) : parts.account, missed]
                    .filter(Boolean)
                    .join(" · ")}
                </AppText>
              </View>
            </>
          ) : (
            <>
              <Chip size={PAGE} color={theme.selected} ink={theme.text} icon="calendar" />
              <RowText title={m.nav_schedule()} detail={missed || null} />
            </>
          )}
        </PressRow>
      </Group>
    </View>
  );
}
