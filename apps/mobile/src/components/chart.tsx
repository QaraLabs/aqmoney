import { Fragment, useId, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import Animated from "react-native-reanimated";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { AppText } from "./text.tsx";

// Lines over time. A finger along the chart picks a point, whose figures the screen states above it; lifted, the
// screen is back to now. The figures are in the text around it, so VoiceOver skips the drawing.

export interface ChartLine {
  readonly color: string;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly dashed?: boolean;
  /** Its colour fades down under it to the foot of the chart. */
  readonly filled?: boolean;
}

const AXIS = { fontSize: 11, lineHeight: 14 } as const;
const PAD = 8;
const SCALE_WIDTH = 46;
const STAMP_HEIGHT = 26;
const STAMP_WIDTH = 72;

export function LineChart({
  lines,
  domain,
  height,
  marks,
  ruled = true,
  scale,
  stamps,
  onPick,
}: {
  /** Drawn in order: the last is on top. */
  lines: ReadonlyArray<ChartLine>;
  /** The first and the last x. */
  domain: readonly [first: number, last: number];
  height: number;
  /** Where the picked x is on each line. */
  marks?: ReadonlyArray<{ readonly x: number; readonly y: number; readonly color: string }>;
  /** A line down through them. */
  ruled?: boolean;
  /** Figures up the side, each with a hairline across. */
  scale?: ReadonlyArray<{ readonly y: number; readonly label: string }>;
  /** Names over the chart at their x, a dashed line down from any but the first x. */
  stamps?: ReadonlyArray<{ readonly x: number; readonly label: string }>;
  /** The whole x under the finger, or null once it lifts. */
  onPick?: (x: number | null) => void;
}) {
  const theme = useTheme();
  const id = useId();
  const [width, setWidth] = useState(0);
  const [first, last] = domain;
  const left = scale ? SCALE_WIDTH : PAD;
  const top = stamps ? STAMP_HEIGHT : PAD;
  const { x, y } = useMemo(() => {
    const values = [
      ...lines.flatMap((line) => line.points.map((p) => p.y)),
      ...(scale ?? []).map((each) => each.y),
    ];
    const low = Math.min(...values);
    const high = Math.max(...values);
    const range = high - low || 1;
    return {
      x: (value: number) => left + ((value - first) / (last - first || 1)) * (width - left - PAD),
      y: (value: number) => height - PAD - ((value - low) / range) * (height - top - PAD),
    };
  }, [lines, scale, first, last, width, height, left, top]);

  const path = (points: ChartLine["points"]) =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`)
      .join("");
  const pick = (at: number) => {
    const share = (at - left) / (width - left - PAD);
    onPick?.(Math.round(first + Math.min(1, Math.max(0, share)) * (last - first)));
  };
  const gesture = Gesture.Pan()
    .enabled(onPick !== undefined && width > 0)
    // sideways is the chart's, up and down is the screen's scroll
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onStart((event) => {
      scheduleOnRN(tick);
      scheduleOnRN(pick, event.x);
    })
    .onUpdate((event) => scheduleOnRN(pick, event.x))
    .onFinalize(() => {
      if (onPick) {
        scheduleOnRN(onPick, null);
      }
    });

  const at = marks?.[0];
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ height }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 && (
          <Svg width={width} height={height}>
            {scale?.map((each) => (
              <Line
                key={each.y}
                x1={left}
                x2={width - PAD}
                y1={y(each.y)}
                y2={y(each.y)}
                stroke={theme.outline}
                strokeWidth={0.5}
              />
            ))}
            {stamps?.map(
              (stamp) =>
                stamp.x !== first && (
                  <Line
                    key={stamp.x}
                    x1={x(stamp.x)}
                    x2={x(stamp.x)}
                    y1={top - 6}
                    y2={height - PAD}
                    stroke={theme.faint}
                    strokeWidth={1}
                    strokeDasharray="3 4"
                  />
                ),
            )}
            {lines.map(({ filled, color, points }, index) => {
              const [start, end] = [points[0], points.at(-1)];
              return (
                filled &&
                start &&
                end && (
                  <Fragment key={index}>
                    <Defs>
                      <LinearGradient id={`${id}${index}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={color} stopOpacity={0.35} />
                        <Stop offset="1" stopColor={color} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Path
                      d={`${path(points)}L${x(end.x)},${height}L${x(start.x)},${height}Z`}
                      fill={`url(#${id}${index})`}
                    />
                  </Fragment>
                )
              );
            })}
            {at && ruled && (
              <Line
                x1={x(at.x)}
                x2={x(at.x)}
                y1={0}
                y2={height}
                stroke={theme.outlineStrong}
                strokeWidth={1}
              />
            )}
            {lines.map((line, index) => (
              <Path
                // the lines of a chart keep their places
                key={index}
                d={path(line.points)}
                fill="none"
                stroke={line.color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={line.dashed ? "1.5 5.5" : undefined}
              />
            ))}
            {marks?.map((mark, index) => (
              <Circle
                key={index}
                cx={x(mark.x)}
                cy={y(mark.y)}
                r={5}
                fill={mark.color}
                stroke={theme.surface}
                strokeWidth={2}
              />
            ))}
          </Svg>
        )}
        {width > 0 &&
          scale?.map((each) => (
            <AppText
              key={each.y}
              allowFontScaling={false}
              tone="muted"
              figures
              fit
              style={[AXIS, { position: "absolute", left: 0, width: left - 6, top: y(each.y) - 7 }]}
            >
              {each.label}
            </AppText>
          ))}
        {width > 0 &&
          stamps?.map((stamp) => (
            <AppText
              key={stamp.x}
              allowFontScaling={false}
              tone="muted"
              center={stamp.x !== first}
              numberOfLines={1}
              style={[
                AXIS,
                {
                  position: "absolute",
                  top: 0,
                  width: STAMP_WIDTH,
                  left:
                    stamp.x === first
                      ? left
                      : Math.min(width - STAMP_WIDTH, Math.max(0, x(stamp.x) - STAMP_WIDTH / 2)),
                },
              ]}
            >
              {stamp.label}
            </AppText>
          ))}
      </View>
    </GestureDetector>
  );
}

/** One category's part of a whole. */
export interface Slice {
  readonly key: string;
  readonly amount: number;
  readonly color: string;
}

const RING = 38;
const RAISED = 48;
/** The gap between two slices, in points along the ring. */
const GAP = 3;

/** Parts of a whole as a ring. A tap on a slice picks it, what the ring says stands in its middle. */
export function Donut({
  slices,
  picked,
  size,
  onPick,
  icon,
  children,
}: {
  /** In the order they go round from the top. */
  slices: ReadonlyArray<Slice>;
  picked: string | null;
  size: number;
  /** Null for a tap in the middle. */
  onPick: (key: string | null) => void;
  /** Drawn on a slice with room for it. */
  icon: (key: string) => React.ReactNode;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  const radius = (size - RAISED) / 2;
  const middle = size / 2;
  const point = (turn: number) => {
    const angle = (turn - 0.25) * 2 * Math.PI;
    return { x: middle + radius * Math.cos(angle), y: middle + radius * Math.sin(angle) };
  };
  const gap = slices.length > 1 ? GAP / (2 * Math.PI * radius) : 0;
  const arcs = slices.map((slice, index) => {
    const from = slices.slice(0, index).reduce((sum, { amount }) => sum + amount, 0) / total;
    return { ...slice, from, to: from + slice.amount / total };
  });
  const inner = size - 2 * RAISED;
  return (
    <Pressable
      accessible={false}
      onPress={({ nativeEvent: { locationX, locationY } }) => {
        const [dx, dy] = [locationX - middle, locationY - middle];
        tick();
        if (Math.hypot(dx, dy) < inner / 2) {
          onPick(null);
          return;
        }
        const turn = (Math.atan2(dy, dx) / (2 * Math.PI) + 1.25) % 1;
        onPick(arcs.find((arc) => turn < arc.to)?.key ?? null);
      }}
      style={{ width: size, height: size, alignSelf: "center" }}
    >
      <View pointerEvents="none" accessibilityElementsHidden>
        <Svg width={size} height={size}>
          {arcs.length === 0 && (
            <Circle
              cx={middle}
              cy={middle}
              r={radius}
              fill="none"
              stroke={theme.raised}
              strokeWidth={RING}
            />
          )}
          {arcs.map((arc) => {
            const on = arc.key === picked;
            const look = {
              fill: "none",
              stroke: arc.color,
              strokeWidth: on ? RAISED : RING,
              opacity: picked === null || on ? 1 : 0.3,
            };
            if (arcs.length === 1) {
              return <Circle key={arc.key} cx={middle} cy={middle} r={radius} {...look} />;
            }
            // a sliver still shows
            const [start, end] = [
              arc.from + gap / 2,
              Math.max(arc.to - gap / 2, arc.from + gap / 2 + 0.002),
            ];
            const [a, b] = [point(start), point(end)];
            return (
              <Path
                key={arc.key}
                d={`M${a.x},${a.y}A${radius},${radius} 0 ${end - start > 0.5 ? 1 : 0} 1 ${b.x},${b.y}`}
                {...look}
              />
            );
          })}
        </Svg>
        {arcs
          .filter((arc) => arc.to - arc.from > 0.07)
          .map((arc) => {
            const at = point((arc.from + arc.to) / 2);
            return (
              <View
                key={arc.key}
                style={{
                  position: "absolute",
                  left: at.x - ICON / 2,
                  top: at.y - ICON / 2,
                  opacity: picked === null || arc.key === picked ? 1 : 0,
                }}
              >
                {icon(arc.key)}
              </View>
            );
          })}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: RAISED,
          left: RAISED,
          width: inner,
          height: inner,
          paddingHorizontal: 14,
          alignItems: "center",
          justifyContent: "center",
          gap: 3,
        }}
      >
        {children}
      </View>
    </Pressable>
  );
}

/** How large the donut's icons are drawn. */
export const ICON = 34;

/** Months side by side, each a pile of its parts. A tap on one opens it. */
export function MonthBars({
  bars,
  selected,
  height,
  onPick,
}: {
  bars: ReadonlyArray<{
    readonly key: string;
    /** From the foot up. */
    readonly parts: ReadonlyArray<Slice>;
    /** Under the bar. */
    readonly tick: string;
    /** What the bar is and comes to, for VoiceOver. */
    readonly label: string;
  }>;
  selected: string;
  height: number;
  onPick: (key: string) => void;
}) {
  const whole = (parts: ReadonlyArray<Slice>) => parts.reduce((sum, { amount }) => sum + amount, 0);
  const top = Math.max(1, ...bars.map((bar) => whole(bar.parts)));
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {bars.map((bar) => {
        const on = bar.key === selected;
        return (
          <Pressable
            key={bar.key}
            accessibilityRole="button"
            accessibilityLabel={bar.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              tick();
              onPick(bar.key);
            }}
            style={{ flex: 1, gap: 6 }}
          >
            <View style={{ height, justifyContent: "flex-end" }}>
              <Animated.View
                style={{
                  height: Math.max(4, (whole(bar.parts) / top) * height),
                  borderRadius: 5,
                  borderCurve: "continuous",
                  overflow: "hidden",
                  flexDirection: "column-reverse",
                  gap: 1,
                  opacity: on ? 1 : 0.45,
                  backgroundColor: bar.parts.length === 0 ? theme.raised : undefined,
                  transitionProperty: ["height", "opacity"],
                  transitionDuration: 300,
                }}
              >
                {bar.parts.map((part) => (
                  <View
                    key={part.key}
                    style={{ flexGrow: part.amount, flexBasis: 0, backgroundColor: part.color }}
                  />
                ))}
              </Animated.View>
            </View>
            <AppText
              allowFontScaling={false}
              size="caption"
              tone={on ? "text" : "muted"}
              weight={on ? "semibold" : "regular"}
              center
              fit
              style={{ fontSize: 10, lineHeight: 13 }}
            >
              {bar.tick}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
