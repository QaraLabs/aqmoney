import { useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, View } from "react-native";

import {
  defaultTitle,
  NEW_ACCOUNT_TYPES,
  newAccountFields,
  newAccountRows,
  newAccountTypeLabel,
  newAccountValues,
  payoutLabel,
  PAYOUTS,
  withType,
} from "@aqmoney/core/accounts-panel/new-account.ts";
import type {
  NewAccountProblems,
  NewAccountType,
  NewAccountValues,
} from "@aqmoney/core/accounts-panel/new-account.ts";
import { parseBalance } from "@aqmoney/core/accounts-panel/set-balance.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import { amountInputText } from "@aqmoney/core/lib/money.ts";
import { useCreateAccount } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { useCompanies } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BankGlyph } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import type { IconName } from "#/components/icon.tsx";
import { MenuRow, SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AMOUNT, useTyping } from "#/editor/amount-field.tsx";
import { FormSheet, hideKeys } from "#/editor/form-sheet.tsx";
import { BankPicker, CurrencyPicker } from "#/editor/pickers.tsx";
import { AmountRow, ChoiceCircles, DateRow, FormRow, InputRow } from "#/editor/rows.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

const icons: Record<NewAccountType, IconName> = {
  ccard: "card",
  checking: "business",
  cash: "cash",
  deposit: "piggy-bank",
  loan: "hand-coins",
};

/** An account added by hand: what it is, what it holds, and what it is called. */
export default function NewAccountScreen() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>{({ ledger }) => <Form ledger={ledger} />}</WithLedger>
    </View>
  );
}

function Form({ ledger }: { ledger: Ledger }) {
  const router = useRouter();
  const navigation = useNavigation();
  const locale = useLocale();
  const today = useToday();
  const create = useCreateAccount();
  const companies = useCompanies().data;
  const typing = useTyping(AMOUNT);
  const [initial] = useState(() => newAccountValues(ledger.currency, today));
  const [values, setValues] = useState(initial);
  const [usual, setUsual] = useState(false);
  const [problems, setProblems] = useState<NewAccountProblems>({});
  const [picking, setPicking] = useState<"bank" | "currency" | null>(null);
  const change = (next: Partial<NewAccountValues>) => {
    setProblems({});
    setValues((now) => ({ ...now, ...next }));
  };
  const pick = (next: "bank" | "currency") => () => {
    Keyboard.dismiss();
    setPicking(next);
  };
  const text = { onFocus: () => typing.setTyping(null) };
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  const { type } = values;
  const fields = newAccountFields(type);
  const loan = type === "loan";
  const title = defaultTitle(values, companies);
  const currency = ledger.currencyOf(values.instrument);
  // the main currency goes without saying
  const code = values.instrument === ledger.currency ? undefined : currency.shortTitle;
  const instrument = ledger.instruments.get(values.instrument);
  const bank = values.company === null ? undefined : companies?.get(values.company);
  const balance = loan ? m.account_owed_now() : m.account_balance_now();

  // what a deposit or a loan began with is what it holds now, until said otherwise
  const holds = Math.abs(parseBalance(values.balance) ?? 0);

  const submit = () => {
    const rows = newAccountRows(values, { user: ledger.user.id, title, id: crypto.randomUUID() });
    if (rows.problems) {
      refused();
      if (!rows.problems.balance) {
        // what is wrong is said on a row the keypad may cover
        hideKeys(typing);
      }
      return setProblems(rows.problems);
    }
    undoneIfRefused(create.mutateAsync(rows), m.editor_save_failed());
    if (usual && !fields.terms) {
      transactionAccount.set(rows.account.id);
    }
    succeeded();
    router.back();
  };

  return (
    <>
      <FormSheet
        title={m.account_new()}
        kinds={
          <AppText size="label" tone="muted" center>
            {balance}
          </AppText>
        }
        amount={{
          label: balance,
          value: values.balance,
          instrument: values.instrument,
          ledger,
          error: problems.balance,
          onChange: (next) => change({ balance: next }),
        }}
        typing={typing}
        onClose={() => router.back()}
        onSave={submit}
      >
        <ChoiceCircles
          label={m.account_type()}
          options={NEW_ACCOUNT_TYPES.map((each) => ({
            value: each,
            label: newAccountTypeLabel[each](),
            icon: icons[each],
          }))}
          value={type}
          onChange={(next) => {
            setProblems({});
            setValues((now) => withType(now, next));
          }}
        />
        <Group sheet>
          <InputRow
            label={m.account_name()}
            value={values.title}
            placeholder={title}
            autoCapitalize="sentences"
            onChangeText={(next) => change({ title: next })}
            {...text}
          />
          <FormRow
            label={m.editor_currency()}
            value={instrument ? currencyName(instrument, locale) : currency.shortTitle}
            onPress={pick("currency")}
          />
          {fields.bank && (
            <FormRow
              mark={bank && <BankGlyph company={bank.id} size={24} />}
              label={m.account_bank()}
              value={bank?.title ?? m.account_bank_none()}
              placeholder={!bank}
              onPress={pick("bank")}
            />
          )}
          {fields.digits && (
            <InputRow
              label={m.account_digits()}
              value={values.digits}
              placeholder="0000"
              keyboardType="numbers-and-punctuation"
              error={problems.digits}
              onChangeText={(digits) => change({ digits })}
              {...text}
            />
          )}
          {fields.creditLimit && (
            <AmountRow
              id="limit"
              label={m.account_credit_limit()}
              lead={m.account_credit_limit()}
              code={code}
              value={values.creditLimit}
              error={problems.creditLimit}
              onChange={(creditLimit) => change({ creditLimit })}
            />
          )}
        </Group>
        {fields.terms && (
          <Group sheet>
            <AmountRow
              id="opening"
              label={loan ? m.account_opening_loan() : m.account_opening_deposit()}
              lead={loan ? m.account_opening_loan() : m.account_opening_deposit()}
              code={code}
              placeholder={holds ? amountInputText(holds, locale) : undefined}
              value={values.opening}
              error={problems.opening}
              onChange={(opening) => change({ opening })}
            />
            <DateRow
              label={loan ? m.account_opened_loan() : m.account_opened_deposit()}
              value={values.startDate}
              onChange={(startDate) => change({ startDate })}
            />
            <AmountRow
              id="term"
              label={m.account_term()}
              lead={m.account_term()}
              code={m.account_term_months()}
              value={values.term}
              error={problems.term}
              onChange={(term) => change({ term })}
            />
            <AmountRow
              id="rate"
              label={m.account_rate()}
              lead={m.account_rate()}
              code="%"
              value={values.rate}
              error={problems.rate}
              onChange={(rate) => change({ rate })}
            />
            {loan ? (
              <MenuRow
                label={m.account_repayment()}
                value={values.equal ? "equal" : "falling"}
                options={[
                  { value: "equal", label: m.account_repayment_equal() },
                  { value: "falling", label: m.account_repayment_falling() },
                ]}
                onChange={(next) => change({ equal: next === "equal" })}
              />
            ) : (
              <MenuRow
                label={m.account_payout()}
                value={values.payout}
                options={PAYOUTS.map((value) => ({ value, label: payoutLabel[value]() }))}
                onChange={(payout) => change({ payout })}
              />
            )}
            {type === "deposit" && (
              <SwitchRow
                label={m.account_capitalization()}
                value={values.capitalization}
                onChange={(capitalization) => change({ capitalization })}
              />
            )}
          </Group>
        )}
        <Group sheet>
          {!fields.terms && (
            <SwitchRow label={m.account_use_for_new()} value={usual} onChange={setUsual} />
          )}
          <SwitchRow
            label={m.account_include_in_balance()}
            value={values.inBalance}
            onChange={(inBalance) => change({ inBalance })}
          />
          {fields.savings && (
            <SwitchRow
              label={m.account_mark_savings()}
              value={values.savings}
              onChange={(savings) => change({ savings })}
            />
          )}
        </Group>
      </FormSheet>
      {companies && (
        <BankPicker
          open={picking === "bank"}
          companies={companies}
          value={values.company}
          ledger={ledger}
          onChange={(company) => change({ company })}
          onClose={() => setPicking(null)}
        />
      )}
      <CurrencyPicker
        open={picking === "currency"}
        account={ledger.currency}
        value={values.instrument}
        ledger={ledger}
        onChange={(instrument) => change({ instrument })}
        onClose={() => setPicking(null)}
      />
    </>
  );
}
