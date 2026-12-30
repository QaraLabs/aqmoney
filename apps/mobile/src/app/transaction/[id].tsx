import { MenuView } from "@react-native-menu/menu";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Keyboard, Pressable, View } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate, formatDateTime } from "@aqmoney/core/lib/format-date.ts";
import { categorySide } from "@aqmoney/core/lib/ledger.ts";
import { amountInputText, evaluateAmount, impliedQuote } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import { aheadChanges, recordingOf, repeatChanges } from "@aqmoney/core/lib/schedule.ts";
import type { Repeat } from "@aqmoney/core/lib/schedule.ts";
import { filtersOf, soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import {
  useReminderMarkers,
  useReminders,
  useSavePlan,
} from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import {
  useSaveTransactionWithPayee,
  useTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import {
  crossCurrency,
  debtAccountOf,
  isDebtKind,
  newPayee,
  newValues,
  originalCurrency,
  suggestedCharged,
  suggestedReceived,
  transactionFrom,
  valuesOf,
} from "@aqmoney/core/transaction-editor/draft.ts";
import type { EditorValues } from "@aqmoney/core/transaction-editor/draft.ts";
import { accountOptions, categoryOptions } from "@aqmoney/core/transaction-editor/options.ts";
import { parseReceipt } from "@aqmoney/core/transaction-editor/receipt.ts";
import { canSplit } from "@aqmoney/core/transaction-editor/split.ts";
import { useDefaultAccounts } from "@aqmoney/core/transaction-editor/use-default-accounts.ts";
import { labelOf, useSuggestions } from "@aqmoney/core/transaction-editor/use-suggestions.ts";

import { paymentValues } from "#/automation/payments.ts";
import type { Payment } from "#/automation/payments.ts";
import { markPayment, paymentsAtom } from "#/automation/store.ts";
import { useMoneyText } from "#/components/amount.tsx";
import { Button, IconButton, RoundButton } from "#/components/button.tsx";
import { Empty, Gone } from "#/components/gone.tsx";
import { AccountGlyph, PayeeGlyph } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { PressRow } from "#/components/row.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast, undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AMOUNT, useTyping } from "#/editor/amount-field.tsx";
import { CurrencyCode, FormSheet } from "#/editor/form-sheet.tsx";
import { AccountPicker, CategoryPicker, CurrencyPicker, PayeePicker } from "#/editor/pickers.tsx";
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
import { useDeleteWithUndo, useRestore } from "#/lib/use-delete.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { showLike, useList } from "#/lib/view.ts";

/**
 * A transaction's form: `id` opens one, "new" starts one, as a copy of `copy` or as the planned operation `plan`,
 * which saving marks as done, or from the payment `payment` that Shortcuts handed over.
 */
export default function TransactionScreen() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>{({ ledger }) => <Open ledger={ledger} />}</WithLedger>
    </View>
  );
}

function Open({ ledger }: { ledger: Ledger }) {
  const { id, copy, plan, category, kind, payment } = useLocalSearchParams<{
    id: string;
    copy?: string;
    plan?: string;
    category?: string;
    kind?: string;
    payment?: string;
  }>();
  const isNew = id === "new";
  const original = useTransaction(isNew ? undefined : id);
  const source = useTransaction(isNew ? copy : undefined);
  const markers = useReminderMarkers().data;
  const defaults = useDefaultAccounts(ledger);
  const today = useToday();
  const { filters } = useList();
  // kept as it was opened: saving marks the occurrence done, and the form is still closing then
  const [marker, setMarker] = useState<ReminderMarker>();
  const found = plan ? markers?.find((each) => each.id === plan) : undefined;
  if (plan && !marker && found) {
    setMarker(found);
  }

  if (isNew ? !defaults || (copy && source.isPending) || (plan && !markers) : original.isPending) {
    return null;
  }
  if (isNew ? plan && !marker && !found : !original.data) {
    return <Gone />;
  }
  if (original.data?.deleted) {
    return <Deleted transaction={original.data} />;
  }
  if (plan && !marker) {
    return null;
  }
  return (
    <EditorForm
      ledger={ledger}
      original={original.data}
      source={marker ? recordingOf(marker, today) : source.data}
      planned={marker}
      payment={paymentsAtom.get().find((each) => each.id === payment)}
      account={soleAccount(filters, ledger.joined)}
      defaults={defaults}
      category={category}
      kind={kind === "income" ? "income" : "expense"}
    />
  );
}

/** A deleted transaction is not edited: it counts in no total, and Restore brings the form back on it. */
function Deleted({ transaction }: { transaction: Transaction }) {
  const restore = useRestore();
  const router = useRouter();
  return (
    <>
      <SheetHeader title={m.editor_title_edit()} onClose={() => router.back()} />
      <Empty
        icon="trash"
        title={m.editor_deleted_title()}
        description={m.editor_deleted_description()}
      >
        <Button
          small
          icon="arrow-undo"
          onPress={() => {
            restore(transaction);
            router.back();
          }}
        >
          {m.tx_restore()}
        </Button>
      </Empty>
    </>
  );
}

type Picking = "account" | "from" | "to" | "category" | "payee" | "currency" | null;

function EditorForm({
  ledger,
  original,
  source,
  planned,
  payment: incoming,
  account,
  defaults,
  category,
  kind: opening,
}: {
  ledger: Ledger;
  original: Transaction | undefined;
  source: Transaction | undefined;
  planned: ReminderMarker | undefined;
  payment: Payment | undefined;
  account: string | undefined;
  defaults: ReadonlyArray<string> | undefined;
  /** What a new one opens on. */
  category: string | undefined;
  kind: "expense" | "income";
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const locale = useLocale();
  const today = useToday();
  const text = useMoneyText(ledger);
  const [now] = useState(() => new Date());
  const save = useSaveTransactionWithPayee();
  const savePlan = useSavePlan();
  const { data: reminders = [] } = useReminders();
  const { data: markers = [] } = useReminderMarkers();
  const deleteWithUndo = useDeleteWithUndo();
  const [repeat, setRepeat] = useState<Repeat>("once");
  const [picking, setPicking] = useState<Picking>(null);
  // kept as it was opened, as the plan is
  const [payment] = useState(incoming);
  const [initial] = useState((): EditorValues => {
    if (original) {
      return valuesOf(original, ledger, locale);
    }
    if (source) {
      // a plan keeps its own date; a copy is dated today
      const values = valuesOf(source, ledger, locale);
      return planned ? values : { ...values, date: today };
    }
    if (payment) {
      return paymentValues(payment, ledger, locale);
    }
    return {
      ...newValues(ledger, account, undefined, defaults),
      kind: opening,
      categories: category ? [category] : [],
    };
  });
  const { values, change, draft, errorAt } = useEntry(() => initial, ledger);
  const typing = useTyping(original ? null : AMOUNT);
  const close = () => router.back();
  const pick = (next: Picking) => () => {
    Keyboard.dismiss();
    setPicking(next);
  };

  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  const { kind } = values;
  const debt = isDebtKind(kind);
  const instrumentOf = (id: string): InstrumentId =>
    ledger.accountsById.get(id)?.instrument ?? ledger.currency;
  const codeOf = (instrument: InstrumentId) => ledger.currencyOf(instrument).shortTitle;
  const cross = crossCurrency(values, ledger);
  const arriving = cross ? suggestedReceived(values, ledger) : null;
  const paidIn = originalCurrency(values, ledger);
  const charging = paidIn === null ? null : suggestedCharged(values, ledger);
  const spentIn =
    kind === "transfer" ? instrumentOf(values.from) : (paidIn ?? instrumentOf(values.account));

  const { unsure, hold, settle, retype } = useUnsure(values.amount, spentIn);
  const changeAccount = (field: "account" | "from", next: string) => {
    hold();
    const moved = field === "account" && instrumentOf(next) !== instrumentOf(values.account);
    change({ [field]: next, ...(moved && { charged: "" }) });
  };
  const changeAmount = (amount: string) => {
    retype(amount);
    change({ amount });
  };

  // A refund is income in an expense category, so it offers those (lib/ledger.ts, flowOf).
  const [refund, setRefund] = useState(
    () =>
      payment?.kind === "refund" ||
      categorySide(ledger.tagsById.get(values.categories[0] ?? "")) === "expense",
  );
  const isRefund = kind === "income" && refund;
  const side = kind === "income" && !isRefund ? "income" : "expense";
  const typed = evaluateAmount(values.amount);
  const receipt = values.qrCode ? parseReceipt(values.qrCode) : null;
  const suggestions = useSuggestions({
    ledger,
    values,
    side: isRefund ? "expense" : kind,
    amount: typed !== null && typed > 0 ? { units: typed, instrument: spentIn } : null,
    receiptCode: receipt?.code ?? null,
    now,
  });
  const { likely, payees, payeeDomain, isPerson, usual } = suggestions;
  const circles = useMemo(() => {
    const rest = categoryOptions(ledger, side, [], locale).filter((o) => o.parent === null);
    return [...new Set([...likely, ...rest.map((o) => o.value)])];
  }, [likely, ledger, side, locale]);

  const submit = () => {
    if (unsure) {
      return;
    }
    const entry = draft();
    if (!entry) {
      return;
    }
    // a name typed here becomes a payee record, saved with the row that names it
    const merchant = newPayee(values, initial, ledger.user.id) ?? undefined;
    const transaction = transactionFrom(
      merchant ? { ...entry, merchant: merchant.id, payee: merchant.title } : entry,
      original,
      ledger.user.id,
    );
    // a debt has no plan in this app, so it stays a transaction whatever its date
    const repeats = !debt && !original && !planned && repeat !== "once";
    if (repeats || (!debt && transaction.date > today)) {
      undoneIfRefused(
        savePlan.mutateAsync({
          ...(merchant && { merchant: [merchant] }),
          ...(repeats
            ? repeatChanges(transaction, repeat, today)
            : aheadChanges(
                transaction,
                today,
                planned && { marker: planned, reminders, markers },
                original,
              )),
        }),
        m.editor_save_failed(),
      );
      // the list shows what was recorded; what is planned is in Schedule
      showToast({
        title: repeats ? m.editor_repeat_saved() : m.editor_planned_saved(),
        tone: "success",
      });
    } else {
      const saving = save.mutateAsync({
        transaction: payment ? { ...transaction, id: payment.id } : transaction,
        merchant,
        planned,
      });
      undoneIfRefused(
        payment ? saving.then(() => markPayment(payment.id, "recorded")) : saving,
        m.editor_save_failed(),
      );
      succeeded();
    }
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
  // a transfer needs two different accounts, so each side leaves out the other's
  const optionsFor = (current: string, receiving = false, other = "") =>
    accountOptions(ledger, current, m.tx_unknown_account(), receiving, usual, other).filter(
      (o) => o.value !== other || o.value === current,
    );

  const rate = (() => {
    const sent = evaluateAmount(values.amount);
    const received = evaluateAmount(values.received);
    if (!cross || sent === null || received === null) {
      return null;
    }
    const quote = impliedQuote(
      { units: sent, instrument: instrumentOf(values.from) },
      { units: received, instrument: instrumentOf(values.to) },
    );
    return quote && m.editor_rate({ quantity: text(quote.quantity), value: text(quote.value) });
  })();

  const swap = () => {
    // with both amounts typed each goes with its account; one alone would change currency
    const both = cross && values.received.trim() !== "";
    if (both) {
      settle();
    } else {
      hold();
    }
    change({
      from: values.to,
      to: values.from,
      ...(both && { amount: values.received, received: values.amount }),
    });
  };
  const kinds = [
    { value: "expense", label: m.editor_expense() },
    { value: "income", label: m.editor_income() },
    { value: "transfer", label: m.editor_transfer() },
    ...(debtAccountOf(ledger) ? [{ value: "debt", label: m.editor_debt() } as const] : []),
  ] as const;
  const filters = original ? filtersOf(original, ledger) : [];

  return (
    <>
      <FormSheet
        kinds={
          <Segmented
            label={m.editor_kind()}
            value={debt ? "debt" : kind}
            options={kinds}
            onChange={(next) => {
              hold();
              change({ kind: next === "debt" ? "lent" : next });
            }}
          />
        }
        menu={
          original && (
            <MenuView
              actions={[
                { id: "duplicate", title: m.editor_duplicate(), image: "plus.square.on.square" },
                ...(canSplit(original)
                  ? [{ id: "split", title: m.split_action(), image: "arrow.triangle.branch" }]
                  : []),
                {
                  id: "filters",
                  title: "",
                  displayInline: true,
                  subactions: filters.map((filter, index) => ({
                    id: `filter:${index}`,
                    title: filter.label,
                    image: "magnifyingglass",
                  })),
                },
                {
                  id: "delete",
                  title: m.editor_delete(),
                  image: "trash",
                  attributes: { destructive: true },
                },
              ]}
              onPressAction={({ nativeEvent: { event } }) => {
                if (event === "duplicate") {
                  router.replace({
                    pathname: "/transaction/[id]",
                    params: { id: "new", copy: original.id },
                  });
                } else if (event === "split") {
                  router.push({ pathname: "/split", params: { id: original.id } });
                } else if (event === "delete") {
                  // no question first: the toast takes it back
                  deleteWithUndo(original);
                  close();
                } else {
                  const filter = filters[Number(event.slice("filter:".length))];
                  if (filter) {
                    showLike(filter);
                    router.dismissTo("/");
                  }
                }
              }}
            >
              <RoundButton name="ellipsis-horizontal" label={m.editor_more()} />
            </MenuView>
          )
        }
        amount={{
          label: kind === "transfer" ? m.editor_amount_sent() : m.editor_amount(),
          value: values.amount,
          instrument: spentIn,
          ledger,
          error: errorAt("amount"),
          autoFocus: !original,
          onChange: changeAmount,
          currency:
            kind === "expense" || kind === "income" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={m.editor_currency_current({ currency: codeOf(spentIn) })}
                onPress={pick("currency")}
                hitSlop={12}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  opacity: pressed ? 0.5 : 1,
                })}
              >
                <CurrencyCode>{codeOf(spentIn)}</CurrencyCode>
                <Icon name="chevron-down" size={16} color={theme.faint} />
              </Pressable>
            ) : (
              <CurrencyCode>{codeOf(spentIn)}</CurrencyCode>
            ),
        }}
        typing={typing}
        disabled={unsure}
        onClose={close}
        onSave={submit}
      >
        {debt ? (
          <Segmented
            label={m.editor_debt()}
            value={kind}
            options={[
              { value: "lent", label: m.editor_lent() },
              { value: "borrowed", label: m.editor_borrowed() },
            ]}
            onChange={(next) => change({ kind: next })}
            style={{ marginHorizontal: 16 }}
          />
        ) : (
          kind !== "transfer" && (
            <CategoryCircles
              key={side}
              ledger={ledger}
              suggested={circles}
              value={values.categories}
              onChange={(categories) => change({ categories })}
              onAll={pick("category")}
            />
          )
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
            {/* which account the number is for has to be said first */}
            <PressRow disabled={unsure} onPress={swap} style={{ opacity: unsure ? 0.4 : 1 }}>
              <AppText style={{ flex: 1 }}>{m.editor_swap()}</AppText>
              <Icon name="swap-vertical" size={16} weight="medium" color={theme.muted} />
            </PressRow>
            {cross && (
              <AmountRow
                id="received"
                label={m.editor_amount_received()}
                lead={m.editor_credited()}
                code={codeOf(instrumentOf(values.to))}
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
          {paidIn !== null && (
            <AmountRow
              id="charged"
              label={
                kind === "income"
                  ? m.editor_charged_income({ currency: codeOf(instrumentOf(values.account)) })
                  : m.editor_charged_expense({ currency: codeOf(instrumentOf(values.account)) })
              }
              lead={kind === "income" ? m.editor_credited() : m.editor_charged()}
              code={codeOf(instrumentOf(values.account))}
              placeholder={charging ? amountInputText(charging.units, locale) : undefined}
              value={values.charged}
              error={errorAt("charged")}
              onChange={(charged) => change({ charged })}
            />
          )}
          <DateRow value={values.date} onChange={(date) => change({ date })} />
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
              label={debt ? m.editor_person() : m.editor_payee()}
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

          {receipt && (
            <FormRow
              label={m.receipt_title()}
              value={receipt.date ? formatDate(receipt.date, locale) : ""}
              end={
                <IconButton
                  name="close-circle"
                  size={18}
                  label={m.receipt_remove()}
                  color={theme.faint}
                  onPress={() => change({ qrCode: "" })}
                  style={{ marginRight: -12 }}
                />
              }
            />
          )}

          {!original && !planned && !payment && !debt && (
            <RepeatRow value={repeat} once={m.editor_repeat_never} onChange={setRepeat} />
          )}
        </Group>

        <View style={{ alignItems: "center", gap: 2, paddingHorizontal: 16 }}>
          {rate && (
            <AppText size="label" tone="muted" center>
              {rate}
            </AppText>
          )}
          {original && (
            <AppText size="label" tone="muted" center>
              {m.editor_created({ when: formatDateTime(original.created, locale) })}
            </AppText>
          )}
          {original && original.changed !== original.created && (
            <AppText size="label" tone="muted" center>
              {m.editor_updated({ when: formatDateTime(original.changed, locale) })}
            </AppText>
          )}
        </View>
      </FormSheet>

      <AccountPicker
        open={picking === "account" || picking === "from" || picking === "to"}
        title={
          picking === "from"
            ? m.editor_from()
            : picking === "to"
              ? m.editor_to()
              : m.editor_account()
        }
        options={
          picking === "from"
            ? optionsFor(values.from, false, values.to)
            : picking === "to"
              ? optionsFor(values.to, true, values.from)
              : optionsFor(values.account)
        }
        value={picking === "from" ? values.from : picking === "to" ? values.to : values.account}
        ledger={ledger}
        onChange={(next) => {
          if (picking === "to") {
            // what arrived was in the other account's currency
            const moved = instrumentOf(next) !== instrumentOf(values.to);
            change({ to: next, ...(moved && { received: "" }) });
          } else if (picking) {
            changeAccount(picking === "from" ? "from" : "account", next);
          }
        }}
        onClose={() => setPicking(null)}
      />
      <CategoryPicker
        open={picking === "category"}
        side={side}
        value={values.categories}
        ledger={ledger}
        top={
          kind === "income" && (
            <Segmented
              label={m.editor_category()}
              value={isRefund ? "refund" : "income"}
              options={[
                { value: "income", label: m.editor_income() },
                { value: "refund", label: m.editor_refund_short() },
              ]}
              onChange={(next) => {
                setRefund(next === "refund");
                change({ categories: [] });
              }}
            />
          )
        }
        onChange={(categories) => change({ categories })}
        onClose={() => setPicking(null)}
      />
      <PayeePicker
        open={picking === "payee"}
        title={
          kind === "lent"
            ? m.editor_person_lent()
            : kind === "borrowed"
              ? m.editor_person_borrowed()
              : kind === "income"
                ? m.editor_payer_placeholder()
                : m.editor_payee()
        }
        value={values.payee}
        suggestions={suggestions}
        onChange={(payee) => change({ payee })}
        onClose={() => setPicking(null)}
      />
      <CurrencyPicker
        open={picking === "currency"}
        account={instrumentOf(values.account)}
        value={spentIn}
        ledger={ledger}
        onChange={(instrument) => {
          settle();
          change({
            currency: instrument === instrumentOf(values.account) ? "" : String(instrument),
          });
        }}
        onClose={() => setPicking(null)}
      />
    </>
  );
}
