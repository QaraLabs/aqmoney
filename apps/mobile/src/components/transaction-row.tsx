import { MenuView } from "@react-native-menu/menu";
import type { MenuAction } from "@react-native-menu/menu";
import { useRouter } from "expo-router";
import { memo, useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import {
  counterAmount,
  movementTone,
  originalAmount,
  shownAmount,
} from "@aqmoney/core/lib/ledger.ts";
import type { Movement } from "@aqmoney/core/lib/ledger.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { filtersOf } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { transactionParts } from "@aqmoney/core/transaction-row/parts.ts";

import { tap } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useDeleteWithUndo } from "#/lib/use-delete.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { showLike } from "#/lib/view.ts";

import { Amount } from "./amount.tsx";
import { MovementChip } from "./glyphs.tsx";
import { cardCorners, Separator } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER, PressRow, RowText } from "./row.tsx";
import { AppText } from "./text.tsx";

/** A transaction in a row: what it was, where, and the amount in the colour of what happened. */
export function TransactionContent({
  transaction: t,
  ledger,
  planned,
  dated = false,
}: {
  transaction: Transaction;
  ledger: Ledger;
  /** Says its day, where no heading does. */
  dated?: boolean;
  /** Still to come, or missed: its day went by unrecorded. */
  planned?: "upcoming" | "missed";
}) {
  const locale = useLocale();
  const theme = useTheme();
  const { movement, category, label, account, payee } = transactionParts(t, ledger);
  const [title, ...detail] =
    movement === "income" || movement === "expense"
      ? [label, account, payee]
      : movement === "debt"
        ? [payee ?? label, account]
        : [account, label];
  return (
    <>
      <MovementChip movement={movement} category={category} ledger={ledger} size={CHIP} />
      <RowText
        title={title ?? ""}
        detail={[
          dated && formatShortDate(t.date, locale),
          ...detail,
          t.comment,
          ledger.enteredBy(t.user),
        ]
          .filter(Boolean)
          .join(" · ")}
        after={t.qrCode ? <Icon name="receipt" size={13} color={theme.faint} /> : null}
      />
      <Amounts transaction={t} movement={movement} ledger={ledger} missed={planned === "missed"} />
    </>
  );
}

/** What moved, and under it the same in the other currency when there were two. */
function Amounts({
  transaction: t,
  movement,
  ledger,
  missed = false,
}: {
  transaction: Transaction;
  movement: Movement;
  ledger: Ledger;
  missed?: boolean;
}) {
  const locale = useLocale();
  const amount = shownAmount(t, movement);
  const tone = movementTone[movement];
  const second = counterAmount(t, movement) ?? originalAmount(t, movement);
  return (
    <View style={{ alignItems: "flex-end", maxWidth: "46%" }}>
      <Amount
        value={amount}
        currency={ledger.currencyOf(amount.instrument)}
        // money moved between the reader's own accounts changes nothing, so it takes no colour here
        tone={tone === "plain" || tone === "transfer" ? "text" : tone}
      />
      {second && (
        <Amount
          value={second}
          currency={ledger.currencyOf(second.instrument)}
          size="sub"
          tone="muted"
        />
      )}
      {missed && (
        <AppText size="label" tone="caution">
          {formatShortDate(t.date, locale, dateOf(t.date))}
        </AppText>
      )}
    </View>
  );
}

/**
 * A transaction where the page already says its category or its payee: the day stands in place of the icon, once for
 * all of a day, and the row is named by the other one.
 */
export function DatedContent({
  transaction: t,
  ledger,
  within,
  dated,
}: {
  transaction: Transaction;
  ledger: Ledger;
  within: { readonly category?: string | undefined; readonly payee?: string | undefined };
  /** The first of its day. */
  dated: boolean;
}) {
  const locale = useLocale();
  const { movement, category, label, account, payee } = transactionParts(t, ledger);
  const day = dateOf(t.date);
  const [title, ...detail] = [
    payee?.toLocaleLowerCase() !== within.payee?.toLocaleLowerCase() && payee,
    (category === undefined || category.id !== within.category) && label,
    account,
    t.comment,
    ledger.enteredBy(t.user),
  ]
    .filter((part) => typeof part === "string")
    .filter((part) => part !== "");
  return (
    <>
      <View
        accessible={dated}
        accessibilityLabel={formatShortDate(t.date, locale)}
        accessibilityElementsHidden={!dated}
        style={{ width: CHIP, alignItems: "center", opacity: dated ? 1 : 0 }}
      >
        <AppText weight="semibold" figures fit>
          {day.getDate()}
        </AppText>
        <AppText size="caption" tone="muted" fit>
          {new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day)}
        </AppText>
      </View>
      <RowText title={title ?? label} detail={detail.join(" · ")} />
      <Amounts transaction={t} movement={movement} ledger={ledger} />
    </>
  );
}

const CHIP = 38;
/** Where a row's text starts, and the hairline under it. */
export const TRANSACTION_INSET = GUTTER + CHIP + 14;

const SWIPE = 80;

/** One end of a swipe: a square with its icon and its word. */
function SwipeAction({
  icon,
  label,
  color,
  ink,
  onPress,
}: {
  icon: "trash" | "copy";
  label: string;
  color: string;
  ink: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        width: SWIPE,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
      }}
    >
      <Icon name={icon} size={20} color={ink} />
      <AppText size="caption" weight="medium" fit style={{ color: ink, paddingHorizontal: 4 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * A recorded transaction in a list: a tap opens it, a swipe deletes or repeats it, and a long press offers the same
 * with the lists it belongs to.
 */
export const TransactionRow = memo(function TransactionRow({
  transaction: t,
  ledger,
  first,
  last,
  dated,
  children,
}: {
  transaction: Transaction;
  ledger: Ledger;
} & (
  | {
      dated?: boolean;
      /** Its place in the day's card. */
      first: boolean;
      last: boolean;
      children?: never;
    }
  /** Said another way, on a sheet itself. */
  | { children: React.ReactNode; first?: never; last?: never; dated?: never }
)) {
  useLocale();
  const theme = useTheme();
  const router = useRouter();
  const deleteWithUndo = useDeleteWithUndo();
  const swipe = useRef<SwipeableMethods>(null);
  // moved off its place. On a sheet the end of a swipe comes to the row as a tap too, which the tabs' pages do not have
  const aside = useRef(false);
  // the list hands a row's view on to the next transaction as it scrolls
  useEffect(() => {
    swipe.current?.reset();
    aside.current = false;
  }, [t.id]);

  const duplicate = () => {
    swipe.current?.close();
    router.push({ pathname: "/transaction/[id]", params: { id: "new", copy: t.id } });
  };
  const remove = () => {
    tap();
    swipe.current?.close();
    deleteWithUndo(t);
  };
  const filters = filtersOf(t, ledger);
  const actions: Array<MenuAction> = [
    { id: "duplicate", title: m.editor_duplicate(), image: "plus.square.on.square" },
    {
      id: "filters",
      title: "",
      displayInline: true,
      subactions: filters.map((filter, index) => ({
        id: `filter:${index}`,
        title: filter.label,
        image: "line.3.horizontal.decrease",
      })),
    },
    {
      id: "delete",
      title: m.editor_delete(),
      image: "trash",
      attributes: { destructive: true },
    },
  ];
  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.8}
      overshootFriction={8}
      dragOffsetFromLeftEdge={24}
      onSwipeableOpenStartDrag={() => {
        aside.current = true;
      }}
      onSwipeableClose={() => {
        aside.current = false;
      }}
      renderLeftActions={() => (
        <SwipeAction
          icon="copy"
          label={m.editor_duplicate()}
          color={theme.transfer}
          ink="#ffffff"
          onPress={duplicate}
        />
      )}
      renderRightActions={() => (
        <SwipeAction
          icon="trash"
          label={m.editor_delete()}
          color={theme.negative}
          ink="#ffffff"
          onPress={remove}
        />
      )}
      containerStyle={
        children
          ? { backgroundColor: theme.sheet }
          : {
              marginHorizontal: GUTTER,
              backgroundColor: theme.surface,
              ...cardCorners(first === true, last === true),
            }
      }
      childrenContainerStyle={{ backgroundColor: children ? theme.sheet : theme.surface }}
    >
      <MenuView
        shouldOpenOnLongPress
        actions={actions}
        onPressAction={({ nativeEvent: { event } }) => {
          if (event === "duplicate") {
            duplicate();
          } else if (event === "delete") {
            remove();
          } else {
            const filter = filters[Number(event.slice("filter:".length))];
            if (filter) {
              showLike(filter);
              router.dismissTo("/");
            }
          }
        }}
      >
        <PressRow
          accessibilityActions={[
            { name: "duplicate", label: m.editor_duplicate() },
            { name: "delete", label: m.editor_delete() },
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) =>
            actionName === "delete" ? remove() : duplicate()
          }
          onPress={() => {
            if (!aside.current) {
              router.push({ pathname: "/transaction/[id]", params: { id: t.id } });
            }
          }}
          // the menu takes the long press
          onLongPress={() => {}}
        >
          {children ?? <TransactionContent transaction={t} ledger={ledger} dated={dated} />}
        </PressRow>
      </MenuView>
      {!children && !last && (
        <Separator
          inset={TRANSACTION_INSET}
          style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}
        />
      )}
    </ReanimatedSwipeable>
  );
});
