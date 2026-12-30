import { createContext, use, useCallback, useEffect, useId, useMemo, useState } from "react";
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

/** How much of its size each figure of a row can have in its column; all of them take the least. */
const Row = createContext<{ scale: number; report: (id: string, scale: number | null) => void }>({
  scale: 1,
  report: () => {},
});

/** Figures side by side. A long one makes them all smaller, so they are always of one size. */
export function Figures({ children }: { children: React.ReactNode }) {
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
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
          paddingHorizontal: GUTTER,
        }}
      >
        {children}
      </View>
    </Row>
  );
}

const lead = { fontSize: 26, lineHeight: 32 } as const;
const under = { fontSize: 20, lineHeight: 26 } as const;
/** Of a note, to the amount before it. */
const NOTE = 0.62;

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

  const { fontSize, lineHeight } = small ? under : lead;
  const line = (scale: number, fit: boolean) => (
    <>
      <Amount
        value={whole(value)}
        currency={ledger.currencyOf(value.instrument)}
        weight="semibold"
        tone={tone}
        hidden={hidden}
        fit={fit}
        numberOfLines={1}
        style={{ fontSize: fontSize * scale, lineHeight, flexShrink: fit ? 1 : 0 }}
      />
      {note !== undefined && !hidden && (
        <AppText
          tone="muted"
          figures
          numberOfLines={1}
          style={{ fontSize: fontSize * NOTE * scale, lineHeight }}
        >
          {` (${note})`}
        </AppText>
      )}
    </>
  );
  return (
    <Pressable
      disabled={!onOpen}
      accessibilityRole={onOpen && "button"}
      onPress={onOpen}
      onLayout={({ nativeEvent }) => setColumn(nativeEvent.layout.width)}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <AppText size="sub" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </AppText>
        {onOpen && <Icon name="chevron-forward" size={11} weight="bold" color={theme.muted} />}
      </View>
      {/* never seen: how wide it is at its full size, with nothing to stop it */}
      <View
        accessibilityElementsHidden
        pointerEvents="none"
        style={{ position: "absolute", width: 2000, alignItems: "flex-start", opacity: 0 }}
      >
        <View
          onLayout={({ nativeEvent }) => setNatural(nativeEvent.layout.width)}
          style={{ flexDirection: "row" }}
        >
          {line(1, false)}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "baseline" }}>{line(scale, true)}</View>
      {detail}
    </Pressable>
  );
}
