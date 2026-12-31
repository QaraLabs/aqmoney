import { useEffect, useLayoutEffect } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import type { PressableProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { tap, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { Amount, whole } from "./amount.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

// The accounts as a row of round buttons under the balance: a tap shows that one alone, and a second tap goes back to
// all of them. One that is held is picked up: moved, it takes another place; let go where it was, it opens its settings.

const CIRCLE = 74;
const DISC = 58;
const HOLD_MS = 350;
/** A finger held still still moves this much. */
const STILL = 8;
/** This near the screen's edge, the row scrolls under a circle that is carried. */
const EDGE = 56;
const SCROLL_STEP = 7;

type Slots = Readonly<Record<string, number>>;

const slotsOf = (ids: ReadonlyArray<string>): Slots =>
  Object.fromEntries(ids.map((id, slot) => [id, slot]));

/** The places once `id` has taken `to`: those between move over by one. */
function moved(slots: Slots, id: string, to: number): Slots {
  "worklet";
  const from = slots[id] ?? to;
  const placeOf = (each: string, slot: number) => {
    if (each === id) {
      return to;
    }
    if (from < slot && slot <= to) {
      return slot - 1;
    }
    return to <= slot && slot < from ? slot + 1 : slot;
  };
  return Object.fromEntries(
    Object.entries(slots).map(([each, slot]) => [each, placeOf(each, slot)]),
  );
}

interface Carry {
  /** Who stands where. It runs ahead of the order in React while one is carried. */
  readonly slots: SharedValue<Slots>;
  readonly held: SharedValue<string | null>;
  /** Where the carried one is in the row. */
  readonly left: SharedValue<number>;
}

export function Circles({
  ids,
  at,
  onOrder,
  onHold,
  children,
}: {
  ids: ReadonlyArray<string>;
  /** The one that is on, scrolled into sight; -1 for none. */
  at: number;
  onOrder: (ids: Array<string>) => void;
  onHold: (id: string) => void;
  children: (id: string) => React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scroll);
  const slots = useSharedValue(slotsOf(ids));
  const held = useSharedValue<string | null>(null);
  const left = useSharedValue(0);
  const finger = useSharedValue(0);
  /** From the start of the row on the screen to the finger, less where the circle was. */
  const grip = useSharedValue(0);
  const row = ids.length * CIRCLE;
  // the first disc starts where the cards do, and a few that do not fill the row stand in the middle of it
  const padding = Math.max(GUTTER - (CIRCLE - DISC) / 2, (width - row) / 2);

  useEffect(() => {
    if (at >= 0) {
      // half a neighbour shows there is more either way
      scroll.current?.scrollTo({ x: Math.max(0, at * CIRCLE - CIRCLE * 1.4) });
    }
  }, [at, scroll]);
  const order = ids.join();
  useLayoutEffect(() => slots.set(slotsOf(order.split(","))), [order, slots]);

  const follow = () => {
    "worklet";
    const id = held.get();
    if (id === null) {
      return;
    }
    const x = Math.min(Math.max(offset.get() + finger.get() - grip.get(), 0), row - CIRCLE);
    left.set(x);
    const to = Math.round(x / CIRCLE);
    if (to !== slots.get()[id]) {
      slots.set(moved(slots.get(), id, to));
      scheduleOnRN(tick);
    }
  };
  const scrolling = useFrameCallback(() => {
    const step = finger.get() < EDGE ? -SCROLL_STEP : finger.get() > width - EDGE ? SCROLL_STEP : 0;
    const x = Math.min(Math.max(offset.get() + step, 0), Math.max(row + 2 * padding - width, 0));
    if (step !== 0 && x !== offset.get()) {
      scrollTo(scroll, x, 0, false);
      follow();
    }
  }, false);
  const pickUp = () => {
    tap();
    scrolling.setActive(true);
  };
  const putDown = (id: string, still: boolean, places: Slots) => {
    scrolling.setActive(false);
    const next = Object.keys(places).sort((a, b) => (places[a] ?? 0) - (places[b] ?? 0));
    if (next.join() !== order) {
      onOrder(next);
    } else if (still) {
      onHold(id);
    }
  };
  const gestureOf = (id: string) =>
    Gesture.Pan()
      .activateAfterLongPress(HOLD_MS)
      .onStart((event) => {
        const start = (slots.get()[id] ?? 0) * CIRCLE;
        finger.set(event.absoluteX);
        grip.set(offset.get() + event.absoluteX - start);
        left.set(start);
        held.set(id);
        scheduleOnRN(pickUp);
      })
      .onUpdate((event) => {
        finger.set(event.absoluteX);
        follow();
      })
      .onFinalize((event) => {
        // it also ends when it was a tap or a scroll, and nothing was picked up
        if (held.get() === id) {
          held.set(null);
          const still = Math.hypot(event.translationX, event.translationY) < STILL;
          scheduleOnRN(putDown, id, still, slots.get());
        }
      });
  return (
    <Animated.ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: padding }}
    >
      <View style={{ flexDirection: "row", width: row }}>
        {ids.map((id, index) => (
          <GestureDetector key={id} gesture={gestureOf(id)}>
            <Place id={id} index={index} carry={{ slots, held, left }}>
              {children(id)}
            </Place>
          </GestureDetector>
        ))}
      </View>
    </Animated.ScrollView>
  );
}

/** Holds a circle at its place in the row. */
function Place({
  id,
  index,
  carry: { slots, held, left },
  children,
  ...props
}: {
  id: string;
  index: number;
  carry: Carry;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const up = held.get() === id;
    const x = (slots.get()[id] ?? index) * CIRCLE;
    return {
      zIndex: up ? 1 : 0,
      transform: [
        { translateX: up ? left.get() : withTiming(x, { duration: 220 }) },
        { scale: withTiming(up ? 1.12 : 1, { duration: 160 }) },
      ],
    };
  });
  return (
    // all of them are laid out at the start of the row, so a new order moves nothing but the places
    <Animated.View {...props} style={[{ width: CIRCLE, marginRight: -CIRCLE }, style]}>
      {children}
    </Animated.View>
  );
}

export function Circle({
  name,
  value,
  ledger,
  hidden,
  on,
  narrowed,
  onPress,
  children,
  ...props
}: Omit<PressableProps, "style" | "children" | "onPress"> & {
  name: string;
  value: Money;
  ledger: Ledger;
  hidden: boolean;
  on: boolean;
  /** One of the row is on. It stands out by its fill: the others step back to grey, their logos as they were. */
  narrowed: boolean;
  onPress: () => void;
  /** What is on the disc. */
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const lit = theme.dark ? theme.selected : theme.surface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      {...props}
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => ({
        alignItems: "center",
        gap: 6,
        paddingVertical: 6,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: DISC,
          height: DISC,
          borderRadius: DISC / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: on ? lit : narrowed ? theme.raised : theme.surface,
        }}
      >
        {children}
      </View>
      <View style={{ alignSelf: "stretch", paddingHorizontal: 4 }}>
        <AppText
          size="caption"
          weight={on ? "semibold" : "regular"}
          tone={narrowed && !on ? "muted" : "text"}
          center
          numberOfLines={1}
        >
          {name}
        </AppText>
        <Amount
          value={whole(value)}
          currency={ledger.currencyOf(value.instrument)}
          size="caption"
          tone="muted"
          center
          hidden={hidden}
        />
      </View>
    </Pressable>
  );
}
