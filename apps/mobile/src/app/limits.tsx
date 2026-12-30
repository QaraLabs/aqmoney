import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";

import { budgetRow } from "@aqmoney/core/budget/budget.ts";
import type { BudgetLine } from "@aqmoney/core/budget/budget.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { formatComparedMonth, formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { amountInputText, evaluateAmount, sumMoney, toUnits } from "@aqmoney/core/lib/money.ts";
import { monthSchema, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { useBudgets, useSaveBudget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Budget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount } from "#/components/amount.tsx";
import { lineTitle } from "#/components/budget-rows.tsx";
import { Button } from "#/components/button.tsx";
import { CategoryIcon, ICON, ICON_GAP } from "#/components/category-icon.tsx";
import { Gone } from "#/components/gone.tsx";
import { GUTTER } from "#/components/row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AmountInput, TypingProvider, useTyping } from "#/editor/amount-field.tsx";
import { SaveBar } from "#/editor/form-sheet.tsx";
import { useBudget } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { refused, succeeded, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Every category's plan for one month on one side, typed one after another and saved at once. */
export default function LimitsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ month: string; kind?: string }>();
  const month = monthSchema.safeParse(params.month).data;
  const kind = params.kind === "income" ? "income" : "expense";
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>
        {(props) => (month ? <Loaded {...props} month={month} kind={kind} /> : <Gone />)}
      </WithLedger>
    </View>
  );
}

interface Line extends Pick<BudgetLine, "tag" | "plan" | "locked" | "row"> {
  readonly title: string;
  readonly nested: boolean;
}

function Loaded(props: ScreenProps & { month: Month; kind: BreakdownKind }) {
  const { month, kind, ledger } = props;
  const view = useBudget(props, month, kind);
  const before = useBudgets(shiftMonth(month, -1), shiftMonth(month, -1)).data;
  const lines = useMemo(
    () =>
      view?.groups.flatMap((group): Array<Line> => {
        // a category with subcategories has its own limit among theirs, and on this list it is the one on top
        const own = group.lines.find((line) => line.tag.id === group.tag.id) ?? group;
        return [
          { ...own, title: group.tag.title, nested: false },
          ...group.lines
            .filter((line) => line !== own)
            .map((line) => ({ ...line, title: lineTitle(group, line), nested: true })),
        ];
      }),
    [view],
  );
  return (
    lines &&
    before && <Form ledger={ledger} month={month} kind={kind} current={lines} before={before} />
  );
}

/** The amount typed into a stored plan; nothing for one that only follows the planned operations. */
const typedIn = (row: Budget | undefined, kind: BreakdownKind, locale: string): string => {
  const [value, locked] =
    kind === "expense" ? [row?.outcome, row?.outcomeLock] : [row?.income, row?.incomeLock];
  return locked ? amountInputText(toUnits(value ?? 0), locale) : "";
};

function Form({
  ledger,
  month,
  kind,
  current,
  before,
}: {
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  current: ReadonlyArray<Line>;
  /** The month before's plans. */
  before: ReadonlyArray<Budget>;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const save = useSaveBudget();
  // a sync while the reader types moves no row and undoes no figure
  const [lines] = useState(current);
  const [initial] = useState(
    () => new Map(lines.map((line) => [line.tag.id, typedIn(line.row, kind, locale)])),
  );
  const [texts, setTexts] = useState<ReadonlyMap<string, string>>(initial);
  const typing = useTyping(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const changed = lines.filter(({ tag: { id } }) => texts.get(id) !== initial.get(id));
  const dirty = changed.length > 0;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);
  const change = useCallback((id: string, text: string) => {
    setWrong(null);
    setTexts((now) => new Map(now).set(id, text));
  }, []);

  // the keypad takes half of the list: the field it types into stays in sight over it
  const scroll = useRef<ScrollView>(null);
  const places = useRef(new Map<string, number>());
  const view = useRef({ height: 0, offset: 0 });
  const place = useCallback((id: string, y: number) => void places.current.set(id, y), []);
  const reveal = useCallback(() => {
    const y = typing.typing === null ? undefined : places.current.get(typing.typing);
    const { height, offset } = view.current;
    if (y !== undefined && (y < offset || y + 2 * ROW > offset + height)) {
      scroll.current?.scrollTo({ y: Math.max(0, y - ROW), animated: true });
    }
  }, [typing.typing]);
  useEffect(reveal, [reveal]);

  const amountOf = (id: string) => {
    const text = texts.get(id) ?? "";
    return text.trim() === "" ? null : evaluateAmount(text);
  };
  const total = sumMoney(
    ledger.currency,
    lines.map(({ tag, plan }) => ({
      // with nothing typed a category still takes what is planned in it
      units:
        (texts.get(tag.id) ?? "").trim() === ""
          ? planned(plan.units, initial.get(tag.id))
          : (amountOf(tag.id) ?? 0),
      instrument: ledger.currency,
    })),
  );
  const fill = new Map(
    before.flatMap((row) => {
      const text = row.tag === null ? "" : typedIn(row, kind, locale);
      return row.tag !== null &&
        text !== "" &&
        (texts.get(row.tag) ?? "") === "" &&
        texts.has(row.tag)
        ? [[row.tag, text] as const]
        : [];
    }),
  );
  const submit = () => {
    const rows = changed.map(({ tag, row }) => ({ tag, row, amount: amountOf(tag.id) }));
    const bad = rows.find(
      ({ tag, amount }) =>
        (amount === null && (texts.get(tag.id) ?? "").trim() !== "") ||
        (amount !== null && amount < 0),
    );
    if (bad) {
      refused();
      setWrong(bad.tag.id);
      return typing.setTyping(bad.tag.id);
    }
    if (rows.length > 0) {
      undoneIfRefused(
        save.mutateAsync(
          rows.map(({ tag, row, amount }) =>
            budgetRow({ month, tag: tag.id, kind, amount }, row, ledger.user.id),
          ),
        ),
        m.editor_save_failed(),
      );
      succeeded();
    }
    router.back();
  };
  const ids = lines.map(({ tag }) => tag.id);
  const next = typing.typing === null ? undefined : ids[ids.indexOf(typing.typing) + 1];
  return (
    <TypingProvider value={typing.context}>
      <SheetHeader
        title={kind === "expense" ? m.budget_edit_limits() : m.budget_edit_income()}
        onClose={() => router.back()}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: GUTTER,
          paddingBottom: 8,
        }}
      >
        <AppText tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {formatMonth(month, locale)}
        </AppText>
        <Amount
          value={total}
          currency={ledger.currencyOf(ledger.currency)}
          size="section"
          style={{ flexShrink: 1 }}
        />
      </View>
      {fill.size > 0 && (
        <View style={{ flexDirection: "row", paddingHorizontal: GUTTER, paddingBottom: 8 }}>
          <Button
            small
            variant="secondary"
            icon="copy"
            onPress={() => {
              tick();
              setTexts((now) => new Map([...now, ...fill]));
            }}
          >
            {m.budget_fill_from({ month: formatComparedMonth(shiftMonth(month, -1), locale) })}
          </Button>
        </View>
      )}
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          view.current.offset = nativeEvent.contentOffset.y;
        }}
        onLayout={({ nativeEvent }) => {
          view.current.height = nativeEvent.layout.height;
          reveal();
        }}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {lines.map((line) => (
          <LimitField
            key={line.tag.id}
            line={line}
            ledger={ledger}
            text={texts.get(line.tag.id) ?? ""}
            placeholder={amountInputText(
              planned(line.plan.units, initial.get(line.tag.id)),
              locale,
            )}
            active={typing.typing === line.tag.id}
            wrong={wrong === line.tag.id}
            onChange={change}
            onPlace={place}
          />
        ))}
      </ScrollView>
      {next !== undefined && (
        <View
          style={{
            alignItems: "flex-end",
            paddingHorizontal: 10,
            paddingTop: 8,
            backgroundColor: theme.keyboard,
          }}
        >
          <Button small variant="secondary" onPress={() => typing.setTyping(next)}>
            {m.budget_next_field()}
          </Button>
        </View>
      )}
      <SaveBar typing={typing} onSave={submit}>
        {m.editor_save()}
      </SaveBar>
    </TypingProvider>
  );
}

/** What a category takes with no amount typed: its planned operations, which a typed plan leaves out of its figure. */
const planned = (units: number, typed: string | undefined): number => (typed ? 0 : units);

const ROW = 48;

const LimitField = memo(function LimitField({
  line: { tag, title, nested },
  ledger,
  text,
  placeholder,
  active,
  wrong,
  onChange,
  onPlace,
}: {
  line: Line;
  ledger: Ledger;
  text: string;
  placeholder: string;
  active: boolean;
  /** What was typed is no amount. */
  wrong: boolean;
  onChange: (id: string, text: string) => void;
  onPlace: (id: string, y: number) => void;
}) {
  const theme = useTheme();
  return (
    <View
      onLayout={({ nativeEvent }) => onPlace(tag.id, nativeEvent.layout.y)}
      style={{
        minHeight: ROW,
        flexDirection: "row",
        alignItems: "center",
        gap: ICON_GAP,
        paddingLeft: nested ? GUTTER + ICON + ICON_GAP : GUTTER,
        paddingRight: GUTTER,
        backgroundColor: active ? theme.raised : undefined,
      }}
    >
      {!nested && <CategoryIcon tag={tag} ledger={ledger} />}
      <AppText
        size={nested ? "sub" : "body"}
        numberOfLines={1}
        style={{ flexShrink: 1, maxWidth: "55%" }}
      >
        {title}
      </AppText>
      <AmountInput
        id={tag.id}
        label={m.plan_budget_field({ name: title })}
        value={text}
        placeholder={placeholder}
        active={active}
        onChange={(next) => onChange(tag.id, next)}
        box={{ flex: 1 }}
        style={{
          minHeight: ROW,
          fontSize: nested ? 16 : 18,
          textAlign: "right",
          ...(wrong && { color: theme.negative }),
        }}
      />
    </View>
  );
});
