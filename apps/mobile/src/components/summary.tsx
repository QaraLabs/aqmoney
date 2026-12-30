import { Pressable, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { useTheme } from "#/lib/theme.ts";

import { Amount, whole } from "./amount.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";
import type { Tone } from "./text.tsx";

// What a page opens with, the same on every tab: two figures of one size in two columns, then a drawing, then what
// steers the drawing. Smaller figures under it stand in the same two columns.

export function Figures({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 16,
        paddingHorizontal: GUTTER,
      }}
    >
      {children}
    </View>
  );
}

const lead = { fontSize: 26, lineHeight: 32 } as const;
const under = { fontSize: 20, lineHeight: 26 } as const;

export function Figure({
  label,
  value,
  note,
  detail,
  tone = "text",
  ledger,
  hidden = false,
  small = false,
  onOpen,
}: {
  label: string;
  value: Money;
  /** After the amount: what part of a whole it is. */
  note?: string | undefined;
  /** Under the amount. */
  detail?: React.ReactNode;
  tone?: Tone;
  ledger: Ledger;
  hidden?: boolean;
  /** Under the page's own. */
  small?: boolean;
  /** Opens what it is made of. */
  onOpen?: (() => void) | undefined;
}) {
  const theme = useTheme();
  return (
    <Pressable
      disabled={!onOpen}
      accessibilityRole={onOpen && "button"}
      onPress={onOpen}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <AppText size="sub" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </AppText>
        {onOpen && <Icon name="chevron-forward" size={11} weight="bold" color={theme.muted} />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
        <Amount
          value={whole(value)}
          currency={ledger.currencyOf(value.instrument)}
          weight="semibold"
          tone={tone}
          hidden={hidden}
          style={[small ? under : lead, { flexShrink: 1 }]}
        />
        {note !== undefined && !hidden && (
          <AppText size="sub" tone="muted" figures>
            {`(${note})`}
          </AppText>
        )}
      </View>
      {detail}
    </Pressable>
  );
}
