import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Keyboard, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import {
  repeatOf,
  planTransaction,
  saveMarkerChanges,
  saveReminderChanges,
  transactionOf,
} from "@aqmoney/core/lib/schedule.ts";
import type { Repeat } from "@aqmoney/core/lib/schedule.ts";
import {
  useReminderMarkers,
  useReminders,
  useSavePlan,
} from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Reminder, ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import {
  crossCurrency,
  isDebtKind,
  newPayee,
  newValues,
  suggestedReceived,
  transactionFrom,
  valuesOf,
} from "@aqmoney/core/transaction-editor/draft.ts";
import type { EditorValues } from "@aqmoney/core/transaction-editor/draft.ts";
import {
  categoryOptions,
  currenciesOf,
  optionsOf,
} from "@aqmoney/core/transaction-editor/options.ts";
import { useDefaultAccounts } from "@aqmoney/core/transaction-editor/use-default-accounts.ts";
import { labelOf, useSuggestions } from "@aqmoney/core/transaction-editor/use-suggestions.ts";

import { Button } from "#/components/button.tsx";
import { AccountGlyph, PayeeGlyph } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AMOUNT, useTyping } from "#/editor/amount-field.tsx";
import { FormSheet } from "#/editor/form-sheet.tsx";
import { AccountPicker, CategoryPicker, PayeePicker } from "#/editor/pickers.tsx";
import {
  AmountRow,
  CategoryCircles,
  DateRow,
  FormRow,
  PayeeRow,
  RepeatRow,
  TextRow,
} from "#/editor/rows.tsx";
import { useEntry } from "#/editor/use-entry.ts";
import { succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { useDeletePlan } from "#/lib/use-delete-plan.ts";
import { useSkipOccurrence } from "#/lib/use-skip.ts";

interface PlanValues extends EditorValues {
  readonly repeat: Repeat;
}

/** A planned operation: `id` opens its series, "new" starts one, and `occurrence` is one day of it alone. */
export default function PlanScreen() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>{({ ledger }) => <Open ledger={ledger} />}</WithLedger>
    </View>
  );
}

function Open({ ledger }: { ledger: Ledger }) {
  const { id, occurrence, ...params } = useLocalSearchParams<{
    id: string;
    occurrence?: string;
    /** A new one is for what this transaction was: a subscription's next charge, on `day`. */
    copy?: string;
    day?: string;
    yearly?: string;
  }>();
  const source = useTransaction(params.copy);
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  const defaults = useDefaultAccounts(ledger);
  // kept as it was opened: skipping or deleting takes it away while the form is still closing
  const [kept, setKept] = useState<{ original?: Reminder; marker?: ReminderMarker }>();
  if (!reminders || !markers || !defaults || (params.copy && source.isPending)) {
    return null;
  }
  if (!kept) {
    const original = reminders.find((r) => r.id === id);
    const marker = markers.find((each) => each.id === occurrence);
    if ((id !== "new" && !original) || (occurrence && !marker)) {
      return <Gone />;
    }
    setKept({ original, marker });
    return null;
  }
  return (
    <PlanForm
      ledger={ledger}
      copy={
        source.data && !source.data.deleted && params.day
          ? { ...source.data, date: params.day }
          : undefined
      }
      yearly={params.yearly === "true"}
      original={kept.original}
      occurrence={kept.marker}
      markers={markers}
      defaults={defaults}
    />
  );
}

type Picking = "account" | "from" | "to" | "category" | "payee" | null;

function PlanForm({
  ledger,
  copy,
  yearly,
  original,
  occurrence,
  markers,
  defaults,
}: {
  ledger: Ledger;
  copy: Transaction | undefined;
  /** The copy repeats every year, not every month. */
  yearly: boolean;
  original: Reminder | undefined;
  occurrence: ReminderMarker | undefined;
  markers: ReadonlyArray<ReminderMarker>;
  defaults: ReadonlyArray<string>;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const locale = useLocale();
  const today = useToday();
  const save = useSavePlan();
  const skip = useSkipOccurrence();
  const deletePlan = useDeletePlan();
  const [now] = useState(() => new Date());
  const [picking, setPicking] = useState<Picking>(null);
  const series = original !== undefined && repeatOf(original) !== "once";
  const [initial] = useState((): PlanValues => {
    if (occurrence) {
      return {
        ...valuesOf(transactionOf(occurrence, occurrence.date), ledger, locale),
        repeat: original ? repeatOf(original) : "once",
      };
    }
    if (original) {
      return {
        ...valuesOf(planTransaction(original, markers), ledger, locale),
        repeat: repeatOf(original),
      };
    }
    if (copy) {
      const values = valuesOf(copy, ledger, locale);
      // what the account was charged, as the next one will be
      return {
        ...values,
        amount: values.charged || values.amount,
        currency: "",
        charged: "",
        qrCode: "",
        repeat: yearly ? "year" : "month",
      };
    }
    return { ...newValues(ledger, undefined, undefined, defaults), repeat: "month" };
  });
  const { values, change, draft, errorAt } = useEntry(() => initial, ledger);
  const typing = useTyping(original ? null : AMOUNT);
  const close = () => router.back();
  const pick = (next: Picking) => () => {
    Keyboard.dismiss();
    setPicking(next);
  };
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  // this app plans no debts, but another client may have
  const debt = isDebtKind(values.kind);
  const kind =
    values.kind === "income" ? "income" : values.kind === "transfer" ? "transfer" : "expense";
  const side = kind === "income" ? "income" : "expense";
  const instrumentOf = (id: string) => ledger.accountsById.get(id)?.instrument ?? ledger.currency;
  const paying = kind === "transfer" ? "from" : "account";
  const spentIn = instrumentOf(values[paying]);
  const held = currenciesOf(
    ledger.accountsById.get(values[paying]),
    ledger,
    kind === "transfer" ? values.to : undefined,
  );
  const cross = crossCurrency(values, ledger);
  const arriving = cross ? suggestedReceived(values, ledger) : null;
  const typed = evaluateAmount(values.amount);
  const suggestions = useSuggestions({
    ledger,
    values,
    side: values.kind,
    amount: typed !== null && typed > 0 ? { units: typed, instrument: spentIn } : null,
    receiptCode: null,
    now,
  });
  const { likely, payees, payeeDomain, isPerson, suggestedPayees } = suggestions;
  const circles = useMemo(() => {
    const rest = categoryOptions(ledger, side, [], locale).filter((o) => o.parent === null);
    return [...new Set([...likely, ...rest.map((o) => o.value)])];
  }, [likely, ledger, side, locale]);
  const accounts = ledger.accounts.filter((a) => a.type !== "debt");

  // a plan is never a refund, so a change of side keeps only the categories the new one lists
  const changeKind = (next: "expense" | "income" | "transfer" | "debt") => {
    if (next === "debt") {
      return change({ kind: initial.kind });
    }
    change({
      kind: next,
      ...(next !== "transfer" && {
        categories: values.categories.filter((id) => {
          const tag = ledger.tagsById.get(id);
          return tag !== undefined && (next === "income" ? tag.showIncome : tag.showOutcome);
        }),
      }),
    });
  };

  const submit = () => {
    const entry = draft();
    if (!entry) {
      return;
    }
    const merchant = newPayee(values, initial, ledger.user.id) ?? undefined;
    const legs = transactionFrom(
      merchant ? { ...entry, merchant: merchant.id, payee: merchant.title } : entry,
      undefined,
      ledger.user.id,
    );
    const operation = {
      changed: 0,
      incomeAccount: legs.incomeAccount ?? "",
      outcomeAccount: legs.outcomeAccount ?? "",
      incomeInstrument: legs.incomeInstrument,
      outcomeInstrument: legs.outcomeInstrument,
      income: legs.income,
      outcome: legs.outcome,
      tag: legs.tag,
      merchant: legs.merchant,
      payee: legs.payee,
      comment: legs.comment,
    };
    const { repeat, date } = values;
    const same = original !== undefined && repeatOf(original) === repeat;
    const once = repeat === "once";
    const changes = occurrence
      ? saveMarkerChanges(occurrence, original, { ...occurrence, ...operation, date }, markers)
      : saveReminderChanges(
          {
            ...original,
            ...operation,
            id: original?.id ?? crypto.randomUUID(),
            user: ledger.user.id,
            notify: original?.notify ?? true,
            interval: once ? null : repeat,
            step: once ? 0 : same ? (original.step ?? 1) : 1,
            points: same ? (original.points ?? [0]) : [0],
            startDate: date,
            endDate: once
              ? date
              : original?.endDate && original.endDate >= date && same
                ? original.endDate
                : null,
          },
          markers,
          today,
          original,
        );
    undoneIfRefused(
      save.mutateAsync({ ...(merchant && { merchant: [merchant] }), ...changes }),
      m.editor_save_failed(),
    );
    succeeded();
    close();
  };

  const accountRow = (field: "account" | "from" | "to", label: string) => {
    const on = ledger.accountsById.get(values[field]);
    return (
      <FormRow
        mark={on && <AccountGlyph account={on} size={24} />}
        label={label}
        value={
          (on && (ledger.joined.get(on.id)?.main.title ?? on.title)) ??
          (values[field] ? m.tx_unknown_account() : m.editor_account_placeholder())
        }
        placeholder={!values[field]}
        error={errorAt(field)}
        onPress={pick(field)}
      />
    );
  };

  return (
    <>
      <FormSheet
        title={
          occurrence
            ? m.plan_edit_occurrence()
            : series
              ? m.plan_edit_series()
              : original
                ? m.plan_edit_title()
                : m.plan_new_title()
        }
        kinds={
          <Segmented
            label={m.editor_kind()}
            value={debt ? "debt" : kind}
            options={[
              { value: "expense", label: m.editor_expense() },
              { value: "income", label: m.editor_income() },
              { value: "transfer", label: m.editor_transfer() },
              ...(isDebtKind(initial.kind)
                ? [{ value: "debt", label: m.editor_debt() } as const]
                : []),
            ]}
            onChange={changeKind}
          />
        }
        amount={{
          label: m.editor_amount(),
          value: values.amount,
          instrument: spentIn,
          ledger,
          error: errorAt("amount"),
          autoFocus: !original,
          onChange: (amount) => change({ amount }),
          currencies: held && {
            value: values[paying],
            options: held,
            onChange: (id) => change({ [paying]: id }),
          },
        }}
        typing={typing}
        onClose={close}
        onSave={submit}
      >
        {kind !== "transfer" && !debt && (
          <CategoryCircles
            key={side}
            ledger={ledger}
            suggested={circles}
            value={values.categories}
            onChange={(categories) => change({ categories })}
            onAll={pick("category")}
          />
        )}
        {kind === "transfer" && (
          <Group sheet>
            {accountRow("from", m.editor_from())}
            {accountRow("to", m.editor_to())}
            {cross && (
              <AmountRow
                id="received"
                label={m.editor_amount_received()}
                lead={m.editor_credited()}
                code={ledger.currencyOf(instrumentOf(values.to)).shortTitle}
                placeholder={arriving ? amountInputText(arriving.units, locale) : undefined}
                value={values.received}
                error={errorAt("received")}
                onChange={(received) => change({ received })}
              />
            )}
          </Group>
        )}
        <Group sheet>
          {kind !== "transfer" && accountRow("account", m.editor_account())}
          <DateRow
            value={values.date}
            label={occurrence || values.repeat === "once" ? m.editor_date() : m.plan_start()}
            onChange={(date) => change({ date })}
          />
          {!occurrence && (
            <RepeatRow
              value={values.repeat}
              once={m.plan_repeat_once}
              onChange={(repeat) => change({ repeat })}
            />
          )}
          {kind !== "transfer" && (
            <PayeeRow
              mark={
                values.payee ? (
                  <PayeeGlyph
                    domain={payeeDomain(values.payee)}
                    person={isPerson(values.payee)}
                    size={24}
                  />
                ) : undefined
              }
              label={m.editor_payee()}
              value={labelOf(payees, values.payee)}
              error={errorAt("payee")}
              suggestions={suggestedPayees}
              domainOf={payeeDomain}
              onPick={pick("payee")}
              onClear={() => change({ payee: "" })}
              onSelect={(payee) => change({ payee })}
            />
          )}
          <TextRow
            label={m.editor_comment()}
            value={values.comment}
            onChange={(comment) => change({ comment })}
            onFocus={() => typing.setTyping(null)}
          />
        </Group>
        {original && (
          <View style={{ gap: 10, paddingHorizontal: 16 }}>
            {series && !occurrence && (
              <AppText size="label" tone="muted" center>
                {m.plan_series_description()}
              </AppText>
            )}
            {occurrence ? (
              <>
                {series && (
                  <Button
                    variant="secondary"
                    icon="repeat"
                    onPress={() =>
                      router.replace({ pathname: "/plan/[id]", params: { id: original.id } })
                    }
                  >
                    {m.plan_edit_series()}
                  </Button>
                )}
                <Button
                  variant="destructive"
                  icon="play-skip-forward"
                  onPress={() => {
                    skip(occurrence);
                    close();
                  }}
                >
                  {m.plan_skip()}
                </Button>
              </>
            ) : (
              <Button
                variant="destructive"
                icon="trash"
                onPress={() => deletePlan(original, close)}
              >
                {series ? m.plan_delete_series() : m.editor_delete()}
              </Button>
            )}
          </View>
        )}
      </FormSheet>

      {(["account", "from", "to"] as const).map((field) => (
        <AccountPicker
          key={field}
          open={picking === field}
          title={{ account: m.editor_account, from: m.editor_from, to: m.editor_to }[field]()}
          options={optionsOf(
            accounts,
            ledger,
            values[field],
            field === "from" ? values.to : field === "to" ? values.from : "",
          )}
          value={values[field]}
          ledger={ledger}
          onChange={(id) => {
            // what arrives was in the other account's currency
            const moved = field === "to" && instrumentOf(id) !== instrumentOf(values.to);
            change({ [field]: id, ...(moved && { received: "" }) });
          }}
          onClose={() => setPicking(null)}
        />
      ))}
      <CategoryPicker
        open={picking === "category"}
        side={side}
        value={values.categories}
        ledger={ledger}
        onChange={(categories) => change({ categories })}
        onClose={() => setPicking(null)}
      />
      <PayeePicker
        open={picking === "payee"}
        title={m.editor_payee()}
        value={values.payee}
        suggestions={suggestions}
        onChange={(payee) => change({ payee })}
        onClose={() => setPicking(null)}
      />
    </>
  );
}
