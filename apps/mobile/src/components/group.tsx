import { Children, createContext, Fragment, isValidElement, useContext } from "react";
import { StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

// Lists in cards on a grey page, as in the system's own apps (inset grouped).

/** The corners iOS 26 gives a card, on every version. */
export const CARD_RADIUS = 24;

export const cardCorners = (first: boolean, last: boolean): ViewStyle => ({
  borderCurve: "continuous",
  borderTopLeftRadius: first ? CARD_RADIUS : 0,
  borderTopRightRadius: first ? CARD_RADIUS : 0,
  borderBottomLeftRadius: last ? CARD_RADIUS : 0,
  borderBottomRightRadius: last ? CARD_RADIUS : 0,
});

/** The hairline between two rows; it starts where their text does. */
export function Separator({
  inset = GUTTER,
  style,
}: {
  inset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          // a border, not a view this thin: between two pixels, that one is rounded down to nothing
          height: 1,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: theme.outline,
          marginLeft: inset,
        },
        style,
      ]}
    />
  );
}

/** What a card is about, in small grey over it, with what is done to it beside, and its figure at the end. */
export function GroupHeading({
  title,
  beside,
  end,
}: {
  title: string;
  beside?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        paddingHorizontal: GUTTER * 2,
        paddingBottom: 7,
      }}
    >
      <View style={{ flexShrink: 1, flexDirection: "row", alignItems: "center" }}>
        <AppText size="label" tone="muted" accessibilityRole="header" fit style={{ flexShrink: 1 }}>
          {title}
        </AppText>
        {beside}
      </View>
      {end}
    </View>
  );
}

/** Everything inside stands on a sheet, which is a step lighter in the dark. */
export const OnSheet = createContext(false);

/** One row of a card whose rows a list draws one by one. */
export function GroupRow({
  first,
  last,
  inset,
  sheet: raised = false,
  children,
}: {
  first: boolean;
  last: boolean;
  inset?: number;
  sheet?: boolean;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const sheet = useContext(OnSheet) || raised;
  return (
    <View
      style={{
        marginHorizontal: GUTTER,
        overflow: "hidden",
        backgroundColor: sheet ? theme.sheetCell : theme.surface,
        ...cardCorners(first, last),
      }}
    >
      {children}
      {!last && (
        <Separator inset={inset} style={{ position: "absolute", bottom: 0, left: 0, right: 0 }} />
      )}
    </View>
  );
}

/** Rows in one card, a hairline between them, with the system's small heading and note around it. */
export function Group({
  title,
  beside,
  end,
  note,
  inset,
  sheet: raised = false,
  style,
  children,
}: {
  title?: string | undefined;
  /** Stands right after the title. */
  beside?: React.ReactNode;
  /** Stands at the end of the title's line. */
  end?: React.ReactNode;
  note?: string | undefined;
  /** Where the rows' text starts. */
  inset?: number;
  /** Stands on a sheet, which is a step lighter in the dark. */
  sheet?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const sheet = useContext(OnSheet) || raised;
  const rows = Children.toArray(children);
  if (rows.length === 0) {
    return null;
  }
  return (
    <View style={style}>
      {title && <GroupHeading title={title} beside={beside} end={end} />}
      <View
        style={{
          marginHorizontal: GUTTER,
          overflow: "hidden",
          borderCurve: "continuous",
          borderRadius: CARD_RADIUS,
          backgroundColor: sheet ? theme.sheetCell : theme.surface,
        }}
      >
        {rows.map((row, index) => (
          // by the child's own key: a row that comes or goes leaves the others as they are
          <Fragment key={isValidElement(row) ? row.key : index}>
            {index > 0 && <Separator inset={inset} />}
            {row}
          </Fragment>
        ))}
      </View>
      {note && (
        <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER * 2, paddingTop: 7 }}>
          {note}
        </AppText>
      )}
    </View>
  );
}
