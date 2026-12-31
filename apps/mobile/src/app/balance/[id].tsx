import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";

import {
  adjustmentTo,
  canSetWithoutAdjustment,
  parseBalance,
  withBalance,
} from "@aqmoney/core/accounts-panel/set-balance.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { amountInputText, toUnits } from "@aqmoney/core/lib/money.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import { useSaveAccount } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccount, sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import {
  useSaveTransaction,
  useTransactions,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { categoryOptions } from "@aqmoney/core/transaction-editor/options.ts";
import { suggestCategories } from "@aqmoney/core/transaction-editor/suggest.ts";

import { Amount } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { Gone } from "#/components/gone.tsx";
import { GUTTER } from "#/components/row.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { BigAmount, TypingProvider, useTyping } from "#/editor/amount-field.tsx";
import { CurrencyCode } from "#/editor/form-sheet.tsx";
import { Keypad } from "#/editor/keypad.tsx";
import { CategoryPicker } from "#/editor/pickers.tsx";
import { CategoryCircles, FormError, SumOf } from "#/editor/rows.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** As tall as the categories, so that the keys stay where they are when there are none. */
const CHOICE = 98;

/** What an account actually holds, and whether the difference becomes a transaction. */
export default function BalanceSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <WithLedger>
      {({ ledger }) => {
        const account = ledger.accountsById.get(id);
        return account ? <Balance account={account} ledger={ledger} /> : <Gone />;
      }}
    </WithLedger>
  );
}

/** An account that holds several currencies has a balance in each. */
function Balance({ account, ledger }: { account: Account; ledger: Ledger }) {
  const sides = sidesOf(account, ledger.joined);
  const [picked, setPicked] = useState(account.id);
  const side = sides.find((each) => each.id === picked) ?? account;
  return (
    <Form key={side.id} account={side} ledger={ledger}>
      {sides.length > 1 && (
        <Segmented
          label={m.editor_currency()}
          value={side.id}
          options={sides.map((each) => ({
            value: each.id,
            label: ledger.currencyOf(each.instrument).shortTitle,
          }))}
          onChange={setPicked}
          style={{ marginHorizontal: GUTTER, marginBottom: 14 }}
        />
      )}
    </Form>
  );
}

function Form({
  account,
  ledger,
  children,
}: {
  account: Account;
  ledger: Ledger;
  /** Over the amount. */
  children: React.ReactNode;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const saveAccount = useSaveAccount();
  const saveTransaction = useSaveTransaction();
  const typing = useTyping("amount");
  const [initial] = useState(() => amountInputText(toUnits(account.balance), locale));
  const [text, setText] = useState(initial);
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = text !== initial;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);
  const [wrong, setWrong] = useState(false);
  const [mode, setMode] = useState<"adjust" | "silent">("adjust");
  const [picking, setPicking] = useState(false);

  const target = parseBalance(text);
  const difference = target === null ? 0 : target - toUnits(account.balance);
  const side = difference > 0 ? ("income" as const) : ("expense" as const);
  // each side has its own categories, so one chosen for a gain is not put on a loss
  const [chosen, setChosen] = useState<{ side: typeof side; id: string }>();
  const category = chosen?.side === side ? chosen.id : "";
  const [now] = useState(() => new Date());
  const history = useTransactions().data;
  const circles = useMemo(() => {
    const context = { kind: side, account: account.id, amount: null, payee: "", today: now };
    const likely = history ? suggestCategories(history, ledger, context, 4) : [];
    const rest = categoryOptions(ledger, side, [], locale).filter((o) => o.parent === null);
    return [...new Set([...likely, ...rest.map((o) => o.value)])];
  }, [history, ledger, side, account.id, now, locale]);
  // one, as the web's dialog has it: the last one touched, or none
  const choose = (ids: ReadonlyArray<string>) => setChosen({ side, id: ids.at(-1) ?? "" });

  const submit = () => {
    if (target === null) {
      refused();
      return setWrong(true);
    }
    if (difference !== 0) {
      undoneIfRefused(
        mode === "silent"
          ? saveAccount.mutateAsync(withBalance(account, target))
          : saveTransaction.mutateAsync(
              adjustmentTo(account, target, {
                user: ledger.user.id,
                date: isoDate(new Date()),
                category,
                comment: m.balance_comment(),
              }),
            ),
        m.editor_save_failed(),
      );
      succeeded();
    }
    router.back();
  };

  return (
    <TypingProvider value={typing.context}>
      <View collapsable={false} style={{ backgroundColor: theme.sheet }}>
        <View>
          <SheetHeader
            title={shownAccount(account, ledger.joined).title}
            onClose={() => router.back()}
          />
        </View>
        {children}
        <AppText size="label" tone="muted" center>
          {m.balance_actual()}
        </AppText>
        <BigAmount
          label={m.balance_actual()}
          value={text}
          onChange={(next) => {
            setWrong(false);
            setText(next);
          }}
        >
          <CurrencyCode>{ledger.currencyOf(account.instrument).shortTitle}</CurrencyCode>
        </BigAmount>
        <View
          style={{
            minHeight: 34,
            flexDirection: "row",
            justifyContent: "center",
            gap: 10,
            paddingHorizontal: GUTTER,
          }}
        >
          {wrong ? (
            <FormError>{m.editor_problem_amount_invalid()}</FormError>
          ) : (
            <>
              <SumOf text={text} instrument={account.instrument} ledger={ledger} />
              <View style={{ flexDirection: "row", gap: 4 }}>
                <AppText size="label" tone="muted">
                  {m.balance_difference()}
                </AppText>
                <Amount
                  value={{ units: difference, instrument: account.instrument }}
                  currency={ledger.currencyOf(account.instrument)}
                  size="label"
                  tone="muted"
                  signed
                />
              </View>
            </>
          )}
        </View>
        {canSetWithoutAdjustment(account) && (
          <Segmented
            label={m.balance_mode()}
            value={mode}
            options={[
              { value: "adjust", label: m.balance_mode_adjust() },
              { value: "silent", label: m.balance_mode_silent() },
            ]}
            onChange={setMode}
            style={{ marginHorizontal: GUTTER }}
          />
        )}
        <View style={{ minHeight: CHOICE, justifyContent: "center", marginVertical: 8 }}>
          {mode === "adjust" ? (
            <CategoryCircles
              key={side}
              ledger={ledger}
              suggested={circles}
              value={category ? [category] : []}
              onChange={choose}
              onAll={() => setPicking(true)}
            />
          ) : (
            <AppText size="sub" tone="muted" center style={{ paddingHorizontal: GUTTER * 2 }}>
              {m.balance_silent_description()}
            </AppText>
          )}
        </View>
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
        <CategoryPicker
          open={picking}
          side={side}
          value={category ? [category] : []}
          ledger={ledger}
          onChange={choose}
          onClose={() => setPicking(false)}
        />
      </View>
    </TypingProvider>
  );
}
