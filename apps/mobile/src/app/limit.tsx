import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { budgetRow } from "@aqmoney/core/budget/budget.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { amountInputText, evaluateAmount, SCALE, toUnits } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { useBudgets, useSaveBudget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Budget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useMoneyText } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { CategoryChip } from "#/components/glyphs.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { Gone } from "#/components/gone.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { BigAmount, TypingProvider, useTyping } from "#/editor/amount-field.tsx";
import { CurrencyCode } from "#/editor/form-sheet.tsx";
import { Keypad } from "#/editor/keypad.tsx";
import { FormError, SumOf } from "#/editor/rows.tsx";
import { refused, succeeded, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** What a category may take this month, or is expected to bring. An empty amount clears it. */
export default function LimitSheet() {
  return <WithLedger>{({ ledger }) => <Limit ledger={ledger} />}</WithLedger>;
}

function Limit({ ledger }: { ledger: Ledger }) {
  const params = useLocalSearchParams<{
    tag: string;
    month: string;
    kind?: string;
    spent?: string;
  }>();
  const month = monthSchema.safeParse(params.month).data;
  const budgets = useBudgets(month ?? "", month ?? "").data;
  const tag = ledger.tagsById.get(params.tag);
  if (!month || !tag) {
    return <Gone />;
  }
  return (
    budgets && (
      <Form
        ledger={ledger}
        month={month}
        tag={tag.id}
        kind={params.kind === "income" ? "income" : "expense"}
        row={budgets.find((row) => row.tag === tag.id)}
        // a limit is a round figure that still covers it
        spent={Math.ceil(Number(params.spent ?? 0) / SCALE) * SCALE}
      />
    )
  );
}

function Form({
  ledger,
  month,
  tag: tagId,
  kind,
  row,
  spent,
}: {
  ledger: Ledger;
  month: Month;
  tag: string;
  kind: "expense" | "income";
  row: Budget | undefined;
  /** What the category came to this month, in units. */
  spent: number;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const save = useSaveBudget();
  const money = useMoneyText(ledger);
  const typing = useTyping("amount");
  const tag = ledger.tagsById.get(tagId);
  const [initial] = useState(() => {
    const locked = kind === "expense" ? row?.outcomeLock : row?.incomeLock;
    const value = kind === "expense" ? row?.outcome : row?.income;
    // a limit of 0 is a limit: nothing may be spent
    return locked ? amountInputText(toUnits(value ?? 0), locale) : "";
  });
  const [text, setText] = useState(initial);
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = text !== initial;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);
  const [wrong, setWrong] = useState(false);
  const set = (amount: number | null) => {
    undoneIfRefused(
      save.mutateAsync(budgetRow({ month, tag: tagId, kind, amount }, row, ledger.user.id)),
      m.editor_save_failed(),
    );
    succeeded();
    router.back();
  };
  const submit = () => {
    if (text.trim() === "") {
      return initial === "" ? router.back() : set(null);
    }
    const units = evaluateAmount(text);
    if (units === null || units < 0) {
      refused();
      return setWrong(true);
    }
    set(units);
  };
  return (
    <TypingProvider value={typing.context}>
      <View collapsable={false} style={{ backgroundColor: theme.sheet }}>
        <View>
          <SheetHeader
            title={kind === "expense" ? m.budget_limit() : m.plan_year_plan()}
            onClose={() => router.back()}
          >
            {initial !== "" && (
              <Button small variant="secondary" onPress={() => set(null)}>
                {kind === "expense" ? m.budget_no_limit() : m.budget_no_plan()}
              </Button>
            )}
          </SheetHeader>
        </View>
        <View style={{ alignItems: "center", gap: 6, paddingTop: 12, paddingBottom: 8 }}>
          {tag && <CategoryChip tag={tag} ledger={ledger} size={48} />}
          <AppText size="title" center numberOfLines={1} style={{ paddingHorizontal: 16 }}>
            {tag?.title}
          </AppText>
          <AppText size="label" tone="muted">
            {formatMonth(month, locale)}
          </AppText>
        </View>
        <BigAmount
          label={m.plan_budget_field({ name: tag?.title ?? "" })}
          value={text}
          onChange={(next) => {
            setWrong(false);
            setText(next);
          }}
        >
          <CurrencyCode>{ledger.currencyOf(ledger.currency).shortTitle}</CurrencyCode>
        </BigAmount>
        <View style={{ minHeight: 28, paddingHorizontal: 16 }}>
          {wrong ? (
            <FormError>{m.editor_problem_amount_invalid()}</FormError>
          ) : (
            <SumOf text={text} instrument={ledger.currency} ledger={ledger} />
          )}
        </View>
        {spent > 0 && (
          <View style={{ alignItems: "center", paddingBottom: 14 }}>
            <Button
              small
              variant="secondary"
              onPress={() => {
                tick();
                setWrong(false);
                setText(amountInputText(spent, locale));
              }}
            >
              {`${kind === "expense" ? m.plan_budget_spent() : m.plan_budget_received()} · ${money({
                units: spent,
                instrument: ledger.currency,
              })}`}
            </Button>
          </View>
        )}
        <Keypad onKey={typing.press} />
        <View
          style={{
            backgroundColor: theme.keyboard,
            paddingHorizontal: 6,
            paddingTop: 4,
            paddingBottom: 6,
          }}
        >
          <Button onPress={submit}>{m.editor_save()}</Button>
        </View>
      </View>
    </TypingProvider>
  );
}
