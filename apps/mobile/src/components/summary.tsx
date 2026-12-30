import { View } from "react-native";
import type { ViewStyle } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { useTheme } from "#/lib/theme.ts";

import { Amount, whole } from "./amount.tsx";
import { CARD_RADIUS } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";
import type { Tone } from "./text.tsx";

// What Budget, Analytics and Net worth are laid out with: figures over a chart on the page itself, the one line that
// sums it up, and lists in cards. Text keeps to one column, on the page and in its cards alike.

export const COLUMN = GUTTER * 2;

export function Card({ style, children }: { style?: ViewStyle; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          marginHorizontal: GUTTER,
          paddingVertical: 6,
          overflow: "hidden",
          borderCurve: "continuous",
          borderRadius: CARD_RADIUS,
          backgroundColor: theme.surface,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Figure({
  label,
  value,
  tone = "text",
  ledger,
  hidden = false,
  end = false,
  leads = false,
}: {
  label: string;
  value: Money;
  tone?: Tone;
  ledger: Ledger;
  hidden?: boolean;
  /** Stands at the end of its line. */
  end?: boolean;
  /** A tap on it opens a screen. */
  leads?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexShrink: 1, alignItems: end ? "flex-end" : "flex-start" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <AppText size="sub" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </AppText>
        {leads && <Icon name="chevron-forward" size={11} weight="bold" color={theme.muted} />}
      </View>
      <Amount
        value={whole(value)}
        currency={ledger.currencyOf(value.instrument)}
        weight="semibold"
        tone={tone}
        hidden={hidden}
        style={{ fontSize: 28, lineHeight: 34 }}
      />
    </View>
  );
}

/** The one thing to take from the figures over it. */
export function Summary(props: React.ComponentProps<typeof SummaryRow>) {
  return (
    <Card style={{ paddingVertical: 0 }}>
      <SummaryRow {...props} />
    </Card>
  );
}

/** A sum-up among others in one card. */
export function SummaryRow({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string | false | null | undefined;
  /** Its figure. */
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        minHeight: 64,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: GUTTER,
        paddingVertical: 10,
      }}
    >
      <View style={{ flex: 1 }}>
        <AppText numberOfLines={2}>{title}</AppText>
        {detail && (
          <AppText size="sub" tone="muted">
            {detail}
          </AppText>
        )}
      </View>
      {children}
    </View>
  );
}

/** What the card under it lists. */
export function CardTitle({ children, end }: { children: string; end?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        paddingTop: 24,
        paddingBottom: 10,
        paddingHorizontal: COLUMN,
      }}
    >
      <AppText size="title" accessibilityRole="header" numberOfLines={2} style={{ flexShrink: 1 }}>
        {children}
      </AppText>
      {end}
    </View>
  );
}
