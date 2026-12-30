import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Keyboard, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import {
  deleteReminderChanges,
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
import { categoryOptions, optionsOf } from "@aqmoney/core/transaction-editor/options.ts";
import { useDefaultAccounts } from "@aqmoney/core/transaction-editor/use-default-accounts.ts";
import { labelOf, useSuggestions } from "@aqmoney/core/transaction-editor/use-suggestions.ts";

import { Button, IconButton } from "#/components/button.tsx";
import { AccountGlyph, PayeeGlyph } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AMOUNT, useTyping } from "#/editor/amount-field.tsx";
import { CurrencyCode, FormSheet } from "#/editor/form-sheet.tsx";
import { AccountPicker, CategoryPicker, PayeePicker } from "#/editor/pickers.tsx";
import {
  AmountRow,
  CategoryCircles,
  DateRow,
  FormRow,
  RepeatRow,
  TextRow,
} from "#/editor/rows.tsx";
import { UnsureNotice, useUnsure } from "#/editor/unsure.tsx";
import { useEntry } from "#/editor/use-entry.ts";
import { succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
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
  const { id, occurrence } = useLocalSearchParams<{ id: string; occurrence?: string }>();
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  const defaults = useDefaultAccounts(ledger);
  // kept as it was opened: skipping or deleting takes it away while the form is still closing
  const [kept, setKept] = useState<{ original?: Reminder; marker?: ReminderMarker }>();
  if (!reminders || !markers || !defaults) {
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
  original,
  occurrence,
  markers,
  defaults,
}: {
  ledger: Ledger;
  original: Reminder | undefined;
  occurrence: ReminderMarker | undefined;
  markers: ReadonlyArray<ReminderMarker>;
  defaults: ReadonlyArray<string>;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const today = useToday();
  const save = useSavePlan();
  const skip = useSkipOccurrence();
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
  const spentIn = instrumentOf(kind === "transfer" ? values.from : values.account);
  const code = ledger.currencyOf(spentIn).shortTitle;
  const { unsure, hold, settle, retype } = useUnsure(values.amount, spentIn);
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
  const { likely, payees, payeeDomain, isPerson } = suggestions;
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
    hold();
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
    if (unsure) {
      return;
    }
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

  const remove = () => {
    if (!original) {
      return;
    }
    Alert.alert(
      series ? m.plan_delete_series_title() : m.plan_delete_title(),
      m.plan_delete_description(),
      [
        { text: m.cancel(), style: "cancel" },
        {
          text: m.editor_delete(),
          style: "destructive",
          onPress: () => {
            undoneIfRefused(
              save.mutateAsync(deleteReminderChanges(original, markers, today)),
              m.editor_delete_failed(),
            );
            close();
          },
        },
      ],
    );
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
          onChange: (amount) => {
            retype(amount);
            change({ amount });
          },
          currency: <CurrencyCode>{code}</CurrencyCode>,
        }}
        typing={typing}
        disabled={unsure}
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
        {unsure && (
          <UnsureNotice
            amount={values.amount}
            instrument={spentIn}
            ledger={ledger}
            onKeep={settle}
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
            <FormRow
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
              placeholder={!values.payee}
              error={errorAt("payee")}
              onPress={pick("payee")}
              end={
                values.payee ? (
                  <IconButton
                    name="close-circle"
                    size={18}
                    label={m.combobox_clear()}
                    color={theme.faint}
                    onPress={() => change({ payee: "" })}
                    style={{ marginRight: -12 }}
                  />
                ) : undefined
              }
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
              <Button variant="destructive" icon="trash" onPress={remove}>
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
            if (field !== "to") {
              hold();
            }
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
