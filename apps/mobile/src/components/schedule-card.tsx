import { useRouter } from "expo-router";
import { View } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { shownAmount } from "@aqmoney/core/lib/ledger.ts";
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
import { Chevron, PressRow } from "./row.tsx";
import { AppText } from "./text.tsx";

const line = {
  flexDirection: "row",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: 12,
} as const;

/**
 * The way to the schedule: what is planned next, and how many were missed, said once in grey. Nothing planned, nothing
 * to show.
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
  const missed = agenda.missed.length;
  const next = agenda.days[0]?.transactions[0];
  const parts = next && transactionParts(next, ledger);
  const amount = next && parts && shownAmount(next, parts.movement);
  return (
    <View style={{ paddingTop: 14 }}>
      <Group>
        <PressRow onPress={() => router.push("/schedule")} style={{ minHeight: 60 }}>
          <Chip size={38} color={theme.selected} ink={theme.text} icon="calendar" />
          {/* a line about the schedule, then a line about what is next */}
          <View style={{ flex: 1, gap: 2 }}>
            <View style={line}>
              <AppText numberOfLines={1} style={{ flexShrink: 1 }}>
                {m.nav_schedule()}
              </AppText>
              {missed > 0 && (
                <AppText size="sub" tone="muted" numberOfLines={1}>
                  {m.plan_missed_count({ count: missed })}
                </AppText>
              )}
            </View>
            {next && parts && amount && (
              <View style={line}>
                <AppText size="sub" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {[
                    parts.movement === "expense" || parts.movement === "income"
                      ? parts.label
                      : (parts.payee ?? parts.account),
                    dayAway(next.date, today, locale) ?? formatShortDate(next.date, locale),
                  ].join(" · ")}
                </AppText>
                <Amount
                  value={amount}
                  currency={ledger.currencyOf(amount.instrument)}
                  size="sub"
                  tone={parts.movement === "income" ? "income" : "text"}
                />
              </View>
            )}
          </View>
          <Chevron />
        </PressRow>
      </Group>
    </View>
  );
}
