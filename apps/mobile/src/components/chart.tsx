import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import Animated from "react-native-reanimated";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { IconButton } from "./button.tsx";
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

/** Every chart that opens a page is this tall, with its main line filled and a hairline at its foot. */
export const CHART_HEIGHT = 180;

const AXIS = { fontSize: 11, lineHeight: 14 } as const;
const PAD = 8;
const STAMP_HEIGHT = 32;
const STAMP_WIDTH = 72;
/** About as wide as a figure of the scale. */
const FIGURE_WIDTH = 38;

type Band = ReadonlyArray<{ readonly x: number; readonly low: number; readonly high: number }>;
/** One and the same, so a chart without any is not measured anew each time it is drawn. */
const NO_BANDS: ReadonlyArray<Band> = [];

export function LineChart({
  lines,
  bands = NO_BANDS,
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
  /** How far off a line can be, in ink behind it, one over another. */
  bands?: ReadonlyArray<Band>;
  /** The first and the last x. */
  domain: readonly [first: number, last: number];
  height: number;
  /** Where the picked x is on each line. */
  marks?: ReadonlyArray<{ readonly x: number; readonly y: number; readonly color: string }>;
  /** A line down through them. */
  ruled?: boolean;
  /** Hairlines across, each with its figure standing on it unless a line runs through there. */
  scale?: ReadonlyArray<{ readonly y: number; readonly label: string }>;
  /** Names over the chart at their x, a dashed line down from any between the first x and the last. */
  stamps?: ReadonlyArray<{ readonly x: number; readonly label: string }>;
  /** The whole x under the finger, or null once it lifts. */
  onPick?: (x: number | null) => void;
}) {
  const theme = useTheme();
  const id = useId();
  const [width, setWidth] = useState(0);
  const [first, last] = domain;
  const left = PAD;
  const top = stamps ? STAMP_HEIGHT : PAD;
  const { x, y } = useMemo(() => {
    const values = [
      ...lines.flatMap((line) => line.points.map((p) => p.y)),
      ...bands.flatMap((band) => band.flatMap((p) => [p.low, p.high])),
      ...(scale ?? []).map((each) => each.y),
    ];
    const low = Math.min(...values);
    const high = Math.max(...values);
    const range = high - low || 1;
    return {
      x: (value: number) => left + ((value - first) / (last - first || 1)) * (width - left - PAD),
      y: (value: number) => height - PAD - ((value - low) / range) * (height - top - PAD),
    };
  }, [lines, bands, scale, first, last, width, height, left, top]);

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

  const crossed = (figure: number) =>
    lines.some(({ points }) =>
      points.some((point, index) => {
        const before = points[index - 1] ?? point;
        return (
          x(before.x) < left + FIGURE_WIDTH &&
          Math.min(y(before.y), y(point.y)) < y(figure) &&
          Math.max(y(before.y), y(point.y)) > y(figure) - 16
        );
      }),
    );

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
                stamp.x !== first &&
                stamp.x !== last && (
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
            {bands.map((band, index) => (
              <Path
                key={index}
                d={`${path(band.map((p) => ({ x: p.x, y: p.high })))}${path(
                  band.map((p) => ({ x: p.x, y: p.low })).reverse(),
                ).replace("M", "L")}Z`}
                fill={theme.text}
                fillOpacity={0.08}
              />
            ))}
            {lines.map(({ filled, color, points }, index) => {
              const [start, end] = [points[0], points.at(-1)];
              return (
                filled &&
                start &&
                end && (
                  <Fragment key={index}>
                    <Defs>
                      <LinearGradient id={`${id}${index}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={color} stopOpacity={0.14} />
                        <Stop offset="1" stopColor={color} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Path
                      d={`${path(points)}L${x(end.x)},${height - PAD}L${x(start.x)},${height - PAD}Z`}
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
                // the lines of a chart keep their places; a drawn path does not let go of its dashes, so a solid
                // line never takes over a dashed one's
                key={`${index}${line.dashed ? "-" : ""}`}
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
              <Fragment key={index}>
                {/* a see-through colour does not show the line under it */}
                <Circle cx={x(mark.x)} cy={y(mark.y)} r={6} fill={theme.background} />
                <Circle cx={x(mark.x)} cy={y(mark.y)} r={4} fill={mark.color} />
              </Fragment>
            ))}
          </Svg>
        )}
        {width > 0 &&
          scale
            ?.filter((each) => !crossed(each.y))
            .map((each) => (
              <AppText
                key={each.y}
                allowFontScaling={false}
                tone="muted"
                figures
                style={[AXIS, { position: "absolute", left, top: y(each.y) - 16 }]}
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
              center={stamp.x !== first && stamp.x !== last}
              numberOfLines={1}
              style={[
                AXIS,
                {
                  position: "absolute",
                  top: 0,
                  ...(stamp.x === first
                    ? { left }
                    : stamp.x === last
                      ? { right: PAD }
                      : {
                          width: STAMP_WIDTH,
                          left: Math.min(
                            width - STAMP_WIDTH,
                            Math.max(0, x(stamp.x) - STAMP_WIDTH / 2),
                          ),
                        }),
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

const RING = 20;
const RAISED = 26;
/** The gap between two slices, in points along the ring. */
const GAP = 3;

/** Parts of a whole as a ring. A tap on a slice picks it, what the ring says stands in its middle. */
export function Donut({
  slices,
  picked,
  size,
  onPick,
  children,
}: {
  /** In the order they go round from the top. */
  slices: ReadonlyArray<Slice>;
  picked: string | null;
  size: number;
  /** Null for a tap in the middle. */
  onPick: (key: string | null) => void;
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

interface MonthBar {
  readonly key: string;
  readonly amount: number;
  /** What the month is to come to, once more than it has. */
  readonly expected?: number | undefined;
  /** Under the bar. */
  readonly tick: string;
  /** What the bar is and comes to, for VoiceOver. */
  readonly label: string;
}

/** How many months stand between the arrows. */
const ACROSS = 11;
const ARROW = 40;
const BAR_GAP = 7;
/** Over the bars, so the short ones are easy to hit. */
const BAR_TOP = 8;

/**
 * Every month side by side, one figure each with what is still planned: grey, and the selected one in its colour as far
 * as it has come. A tap on one opens it, the arrows the one before and after, and a drag goes back through the years. The bars are measured against the year around the selected one, so one month with
 * a flat bought in it does not flatten the rest.
 */
export function MonthBars({
  bars,
  selected,
  color,
  level,
  height,
  onPick,
}: {
  bars: ReadonlyArray<MonthBar>;
  selected: ReadonlyArray<string>;
  /** Of the selected ones; the others are grey. */
  color: string;
  /** Drawn across them as a dashed line. */
  level?: number | undefined;
  height: number;
  onPick: (key: string) => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const room = width - 2 * ARROW;
  const step = room / ACROSS;
  const at = Math.max(
    0,
    bars.findIndex((bar) => bar.key === selected.at(-1)),
  );
  const full = (bar: MonthBar) => Math.max(bar.amount, bar.expected ?? 0);
  const top = Math.max(
    1,
    level ?? 0,
    ...bars.slice(Math.max(0, at - ACROSS), at + ACROSS).map(full),
  );
  // two months after the open one are in sight, and the year behind it
  const target = Math.max(0, Math.min(at + 3, bars.length) * step - room);
  const [start] = useState(target);
  const offset = useRef(start);
  useEffect(() => {
    const from = at * step - offset.current;
    // half a point: the offset comes back rounded to a pixel
    if (from < -0.5 || from + step > room + 0.5) {
      scroll.current?.scrollTo({ x: target, animated: true });
    }
  }, [at, step, room, target]);
  const opened = bars.findIndex((bar) => selected.includes(bar.key));
  const arrow = (
    name: "chevron-back" | "chevron-forward",
    label: string,
    to: MonthBar | undefined,
  ) => (
    <IconButton
      name={name}
      label={label}
      size={14}
      disabled={!to}
      onPress={() => {
        if (to) {
          tick();
          onPick(to.key);
        }
      }}
      style={{ width: ARROW, height, marginTop: BAR_TOP }}
    />
  );
  return (
    <View collapsable={false} style={{ flexDirection: "row" }}>
      {arrow("chevron-back", m.ui_previous_month(), bars[opened - 1])}
      <View style={{ width: room }}>
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start, y: 0 }}
          scrollEventThrottle={64}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.x;
          }}
          // whole months between the arrows, never the half of one
          snapToInterval={step}
        >
          {bars.map((bar) => {
            const on = selected.includes(bar.key);
            const whole = full(bar);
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
                style={{
                  width: step,
                  paddingHorizontal: BAR_GAP / 2,
                  paddingVertical: BAR_TOP,
                  gap: 6,
                }}
              >
                <View style={{ height, justifyContent: "flex-end" }}>
                  <Animated.View
                    style={{
                      height: Math.max(3, Math.min(1, whole / top) * height),
                      justifyContent: "flex-end",
                      overflow: "hidden",
                      borderRadius: 5,
                      borderCurve: "continuous",
                      backgroundColor: theme.raised,
                      transitionProperty: "height",
                      transitionDuration: 300,
                    }}
                  >
                    {on && (
                      <View
                        style={{
                          height: whole > 0 ? `${(bar.amount / whole) * 100}%` : "100%",
                          backgroundColor: color,
                        }}
                      />
                    )}
                  </Animated.View>
                </View>
                <AppText
                  allowFontScaling={false}
                  tone={on ? "text" : "muted"}
                  weight={on ? "semibold" : "regular"}
                  center
                  fit
                  style={[AXIS, { marginHorizontal: -BAR_GAP / 2 }]}
                >
                  {bar.tick}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
        {level !== undefined && (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            style={{ position: "absolute", top: BAR_TOP - 1 + (1 - level / top) * height }}
          >
            <Svg width={room} height={2}>
              <Line
                x1={0}
                x2={room}
                y1={1}
                y2={1}
                stroke={theme.text}
                strokeOpacity={0.55}
                strokeDasharray="4 4"
              />
            </Svg>
          </View>
        )}
      </View>
      {arrow("chevron-forward", m.ui_next_month(), opened < 0 ? undefined : bars[at + 1])}
    </View>
  );
}

/** Two stretches of time in as many bars each: the one before in grey, this one in its colour. */
export function ComparedBars({
  parts,
  color,
  height,
}: {
  parts: ReadonlyArray<{ readonly amount: number; readonly now: boolean }>;
  color: string;
  height: number;
}) {
  const theme = useTheme();
  const top = Math.max(1, ...parts.map((part) => part.amount));
  return (
    <View
      accessibilityElementsHidden
      style={{ height, flexDirection: "row", alignItems: "flex-end", gap: 4 }}
    >
      {parts.map((part, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height: Math.max(3, (part.amount / top) * height),
            borderRadius: 4,
            borderCurve: "continuous",
            backgroundColor: part.now ? color : theme.selected,
          }}
        />
      ))}
    </View>
  );
}
