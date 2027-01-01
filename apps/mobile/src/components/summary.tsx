import { createContext, use, useCallback, useEffect, useId, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { Amount, whole } from "./amount.tsx";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";
import type { Tone } from "./text.tsx";

// The figures of a page: one across the screen, for what there is, or two of one size that are also the switch between
// the sides they name.

/** What there is: its name in ink over a figure as large as the screen takes, both in the middle. */
export function Headline({
  label,
  value,
  ledger,
  hidden = false,
  icon,
  hint,
  onPress,
  figure,
  children,
}: {
  label: string;
  value: Money;
  ledger: Ledger;
  hidden?: boolean;
  /** Beside the name, where a tap opens something. */
  icon?: IconName | undefined;
  hint?: string | undefined;
  onPress?: (() => void) | undefined;
  /** What a tap on the figure does, where it is not what one on the name does. */
  figure?: { readonly hint: string; readonly onPress: () => void } | undefined;
  /** Under the figure. */
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  const name = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <AppText size="title" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      {icon && <Icon name={icon} size={12} weight="bold" color={theme.muted} />}
    </View>
  );
  const amount = (
    <Amount
      value={value}
      currency={ledger.currencyOf(value.instrument)}
      size="display"
      hidden={hidden}
    />
  );
  const box = { alignItems: "center", gap: 4, paddingHorizontal: GUTTER, paddingTop: 12 } as const;
  if (figure) {
    return (
      <View style={box}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={hint}
          onPress={onPress}
          hitSlop={{ top: 12, left: 24, right: 24 }}
          style={({ pressed }) => ({ maxWidth: "100%", opacity: pressed ? 0.6 : 1 })}
        >
          {name}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={figure.hint}
          onPress={figure.onPress}
          style={({ pressed }) => ({ maxWidth: "100%", opacity: pressed ? 0.6 : 1 })}
        >
          {amount}
        </Pressable>
        {children}
      </View>
    );
  }
  if (!onPress) {
    // not a button that is off: VoiceOver would call the figure dimmed
    return (
      <View accessible style={box}>
        {name}
        {amount}
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [box, { opacity: pressed ? 0.6 : 1 }]}
    >
      {name}
      {amount}
      {children}
    </Pressable>
  );
}

const PAD = 12;

/** How much of its size each figure of a row can have in its column; all of them take the least. */
const Row = createContext<{ scale: number; report: (id: string, scale: number | null) => void }>({
  scale: 1,
  report: () => {},
});

/** Figures side by side, one of them on. A long one makes them all smaller, so they are always of one size. */
export function FigureTabs({ label, children }: { label: string; children: React.ReactNode }) {
  const [scales, setScales] = useState<Readonly<Record<string, number>>>({});
  const report = useCallback(
    (id: string, scale: number | null) =>
      setScales(({ [id]: before, ...others }) =>
        scale === null ? others : { ...others, [id]: scale },
      ),
    [],
  );
  const scale = Math.min(1, ...Object.values(scales));
  const row = useMemo(() => ({ scale, report }), [scale, report]);
  return (
    <Row value={row}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={label}
        style={{ flexDirection: "row", gap: 8, paddingHorizontal: GUTTER }}
      >
        {children}
      </View>
    </Row>
  );
}

const lead = { fontSize: 24, lineHeight: 30 } as const;

/** One side's figure. On, it stands on a fill; the other one steps back. */
export function FigureTab({
  label,
  value,
  detail,
  tone = "text",
  on,
  onPress,
  ledger,
}: {
  label: string;
  value: Money;
  /** Under the amount. */
  detail: string;
  tone?: Tone;
  on: boolean;
  onPress: () => void;
  ledger: Ledger;
}) {
  const theme = useTheme();
  const id = useId();
  const { scale, report } = use(Row);
  const [column, setColumn] = useState(0);
  const [natural, setNatural] = useState(0);
  useEffect(() => {
    if (column > 0 && natural > 0) {
      report(id, column / natural);
    }
  }, [id, column, natural, report]);
  useEffect(() => () => report(id, null), [id, report]);

  const { fontSize, lineHeight } = lead;
  const line = (scale: number, fit: boolean) => (
    <Amount
      value={whole(value)}
      currency={ledger.currencyOf(value.instrument)}
      weight="semibold"
      tone={tone}
      fit={fit}
      numberOfLines={1}
      style={{ fontSize: fontSize * scale, lineHeight, flexShrink: fit ? 1 : 0 }}
    />
  );
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => ({
        flex: 1,
        paddingHorizontal: PAD,
        paddingVertical: 10,
        borderRadius: 18,
        borderCurve: "continuous",
        backgroundColor: on ? theme.raised : undefined,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppText size="sub" tone={on ? "text" : "muted"} numberOfLines={1}>
        {label}
      </AppText>
      {/* never seen: how wide it is at its full size, with nothing to stop it */}
      <View
        accessibilityElementsHidden
        pointerEvents="none"
        style={{ position: "absolute", width: 2000, alignItems: "flex-start", opacity: 0 }}
      >
        <View onLayout={({ nativeEvent }) => setNatural(nativeEvent.layout.width)}>
          {line(1, false)}
        </View>
      </View>
      <View
        onLayout={({ nativeEvent }) => setColumn(nativeEvent.layout.width)}
        style={{ flexDirection: "row", alignItems: "baseline", opacity: on ? 1 : 0.6 }}
      >
        {line(scale, true)}
      </View>
      <AppText size="sub" tone="muted" fit>
        {detail}
      </AppText>
    </Pressable>
  );
}
