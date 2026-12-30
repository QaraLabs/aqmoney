import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, ScrollView, TextInput, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { evaluateAmount } from "@aqmoney/core/lib/money.ts";
import {
  useSaveTransaction,
  useTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { isRefund } from "@aqmoney/core/lib/ledger.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { canSplit, splitTotal, splitTransaction } from "@aqmoney/core/transaction-editor/split.ts";

import { Amount } from "#/components/amount.tsx";
import { Button, IconButton } from "#/components/button.tsx";
import { CategoryChip } from "#/components/glyphs.tsx";
import { Gone } from "#/components/gone.tsx";
import { CARD_RADIUS } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { PressRow, RowText } from "#/components/row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText, weights } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AmountInput, TypingProvider, useTyping } from "#/editor/amount-field.tsx";
import { hideKeys, SaveBar } from "#/editor/form-sheet.tsx";
import { CategoryPicker } from "#/editor/pickers.tsx";
import { FormError } from "#/editor/rows.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

/** Shares one expense or income out between categories. What the parts do not take stays on it. */
export default function SplitScreen() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>{({ ledger }) => <Open ledger={ledger} />}</WithLedger>
    </View>
  );
}

function Open({ ledger }: { ledger: Ledger }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isPending } = useTransaction(id);
  const [kept, setKept] = useState<Transaction>();
  if (!kept) {
    if (data && canSplit(data)) {
      setKept(data);
    }
    return isPending || data ? null : <Gone />;
  }
  return <Form ledger={ledger} transaction={kept} />;
}

interface Part {
  readonly key: number;
  readonly amount: string;
  readonly category: string;
  readonly comment: string;
}

const part = (key: number): Part => ({ key, amount: "", category: "", comment: "" });

function Form({ ledger, transaction }: { ledger: Ledger; transaction: Transaction }) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const save = useSaveTransaction();
  const typing = useTyping("part-1");
  const income = transaction.income > 0;
  // a refund is income in an expense category, and its parts are too
  const refund = isRefund(transaction, ledger.accountsById, ledger.tagsById);
  const instrument = income ? transaction.incomeInstrument : transaction.outcomeInstrument;
  const currency = ledger.currencyOf(instrument);
  const [first, setFirst] = useState(transaction.tag?.[0] ?? "");
  const [parts, setParts] = useState<ReadonlyArray<Part>>([part(1)]);
  /** The part whose category is being chosen; 0 is what stays. */
  const [picking, setPicking] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ part: number; text: string }>();
  // as in the other forms, a pull on the sheet does not throw away what was typed
  const dirty =
    parts.length > 1 ||
    first !== (transaction.tag?.[0] ?? "") ||
    parts.some((each) => each.amount || each.category || each.comment);
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);
  const amounts = parts.map((each) => evaluateAmount(each.amount) ?? 0);
  const left = splitTotal(transaction) - amounts.reduce((sum, amount) => sum + amount, 0);
  const update = (key: number, next: Partial<Part>) => {
    setProblem(undefined);
    setParts((list) => list.map((each) => (each.key === key ? { ...each, ...next } : each)));
  };
  const submit = () => {
    const result = splitTransaction(
      transaction,
      { category: first, comment: transaction.comment ?? "" },
      parts.map((each, index) => ({ ...each, amount: amounts[index] ?? 0 })),
    );
    if (!result.ok) {
      refused();
      return setProblem({
        part: result.part,
        text:
          result.problem === "exceeds-total"
            ? m.split_problem_exceeds()
            : m.split_problem_not_positive(),
      });
    }
    undoneIfRefused(save.mutateAsync(result.rows), m.split_failed());
    succeeded();
    router.dismissAll();
  };
  const category = (id: string, key: number) => {
    const tag = ledger.tagsById.get(id);
    return (
      <PressRow
        accessibilityLabel={`${m.editor_category()}: ${tag?.title ?? m.tx_no_category()}`}
        onPress={() => {
          Keyboard.dismiss();
          setPicking(key);
        }}
        style={{ minHeight: 48, paddingVertical: 4, paddingHorizontal: 0 }}
      >
        {tag ? (
          <CategoryChip tag={tag} ledger={ledger} size={32} />
        ) : (
          <View style={{ width: 32, alignItems: "center" }}>
            <Icon name="grid" size={20} color={theme.muted} />
          </View>
        )}
        <RowText title={tag?.title ?? m.editor_category_placeholder()} />
        <Icon name="chevron-expand" size={13} weight="semibold" color={theme.faint} />
      </PressRow>
    );
  };
  const card = {
    marginHorizontal: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: CARD_RADIUS,
    borderCurve: "continuous",
    backgroundColor: theme.sheetCell,
  } as const;
  const head = {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  } as const;
  const picked = picking === 0 ? first : parts.find((each) => each.key === picking)?.category;
  return (
    <TypingProvider value={typing.context}>
      <SheetHeader title={m.split_title()} onClose={() => router.back()} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onScrollBeginDrag={() => hideKeys(typing)}
        contentContainerStyle={{ gap: 14, paddingBottom: 14 }}
      >
        <View style={card}>
          <View style={head}>
            <AppText size="label" tone="muted" style={{ flexShrink: 1 }}>
              {m.split_remainder()}
            </AppText>
            <Amount
              value={{ units: left, instrument }}
              currency={currency}
              weight="medium"
              tone={left > 0 || (left === 0 && parts.length > 1) ? "text" : "negative"}
            />
          </View>
          {category(first, 0)}
          {problem?.part === 0 && <FormError>{problem.text}</FormError>}
        </View>
        {parts.map((each, index) => (
          <View key={each.key} style={card}>
            <View style={head}>
              <AppText size="label" tone="muted">
                {m.split_part({ number: index + 1 })}
              </AppText>
              {parts.length > 1 && (
                <IconButton
                  name="close"
                  size={20}
                  label={m.split_remove_part({ number: index + 1 })}
                  onPress={() => setParts((list) => list.filter((p) => p.key !== each.key))}
                  style={{ marginRight: -12, marginVertical: -4 }}
                />
              )}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <AmountInput
                id={`part-${each.key}`}
                autoFocus={each.key === 1}
                label={m.editor_amount()}
                value={each.amount}
                onChange={(amount) => update(each.key, { amount })}
                box={{ flex: 1 }}
                style={{ minHeight: 48, fontSize: 26, fontWeight: weights.semibold }}
              />
              <AppText tone="muted">{currency.shortTitle}</AppText>
            </View>
            {category(each.category, each.key)}
            <TextInput
              accessibilityLabel={m.editor_comment()}
              placeholder={m.editor_comment()}
              placeholderTextColor={theme.muted}
              selectionColor={theme.brand}
              maxFontSizeMultiplier={1.6}
              value={each.comment}
              onFocus={() => typing.setTyping(null)}
              onChangeText={(comment) => update(each.key, { comment })}
              style={{
                minHeight: 44,
                fontSize: 17,
                color: theme.text,
              }}
            />
            {problem?.part === index + 1 && <FormError>{problem.text}</FormError>}
          </View>
        ))}
        <Button
          variant="quiet"
          icon="add"
          onPress={() =>
            setParts((list) => [...list, part(Math.max(...list.map((p) => p.key)) + 1)])
          }
        >
          {m.split_add()}
        </Button>
      </ScrollView>
      <SaveBar typing={typing} onSave={submit}>
        {m.split_action()}
      </SaveBar>
      <CategoryPicker
        open={picking !== null}
        side={income && !refund ? "income" : "expense"}
        value={picked ? [picked] : []}
        ledger={ledger}
        onChange={(ids) => {
          const next = ids.at(-1) ?? "";
          if (picking === 0) {
            setFirst(next);
          } else if (picking !== null) {
            update(picking, { category: next });
          }
        }}
        onClose={() => setPicking(null)}
      />
    </TypingProvider>
  );
}
