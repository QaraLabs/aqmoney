import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowsDownUpIcon,
  ArrowsSplitIcon,
  ChatTextIcon,
  CopyIcon,
  DotsThreeVerticalIcon,
  FunnelSimpleIcon,
  PlusIcon,
  QrCodeIcon,
  ReceiptIcon,
  RepeatIcon,
  StorefrontIcon,
  TrashIcon,
  UserIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { AmountInput } from "#/components/money/amount-input.tsx";
import { Keypad, replaceText, typeKey } from "#/components/money/keypad.tsx";
import { MerchantGlyph, MerchantLogo } from "#/components/merchant-glyph.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "#/components/ui/combobox.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "#/components/ui/input-group.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useDeleteWithUndo } from "#/hooks/use-delete-with-undo.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMerchantUsage } from "#/hooks/use-merchant-usage.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categorySide, isUndated, shownAmount } from "#/lib/ledger.ts";
import { currencyFormat, hiddenGroups, transactionAccount } from "#/lib/device-preferences.ts";
import { formatDate, formatDateTime, formatTime } from "#/lib/format-date.ts";
import type { KeypadKey } from "#/lib/keypad.ts";
import { localeAtom } from "#/lib/locale.ts";
import { foldPayee, payeeMatch, websiteDomain } from "#/lib/merchant-usage.ts";
import {
  amountInputText,
  decimalMark,
  evaluateAmount,
  formatMoney,
  impliedQuote,
  money,
  type InstrumentId,
} from "#/lib/money.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { aheadChanges, REPEATS, repeatChanges, type Repeat } from "#/lib/schedule.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { filtersOf, onlyFilter } from "#/lib/transaction-filters.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import {
  useReceiptDetails,
  useRestoreTransaction,
  useSaveTransactionWithPayee,
  useTransaction,
  useTransactions,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { useSavePlan, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  balanceAfter,
  crossCurrency,
  DEBT_KINDS,
  debtAccountOf,
  EDITOR_KINDS,
  isDebtKind,
  newPayee,
  newValues,
  originalCurrency,
  payeeOf,
  payeeValue,
  suggestedCharged,
  suggestedReceived,
  toDraft,
  transactionFrom,
  valuesOf,
  type EditorProblem,
  type EditorValues,
} from "../lib/draft.ts";
import { accountOptions, categoryOptions } from "../lib/options.ts";
import { parseReceipt, receiptFrameUrl, sameRegister } from "../lib/receipt.ts";
import { repeatableEntries } from "../lib/repeat.ts";
import { canSplit } from "../lib/split.ts";
import { EditorAccount } from "./editor-account.tsx";
import { EditorCategories } from "./editor-categories.tsx";
import { EditorDebtSide, EditorKind } from "./editor-kind.tsx";
import { frequentAccounts, payeeScores, suggestCategories } from "../lib/suggest.ts";
import { ReceiptScanner } from "./receipt-scanner.tsx";
import { ReceiptDialog, ReceiptFrame, ReceiptItems } from "./receipt-view.tsx";
import { SplitDialog } from "./split-dialog.tsx";

export function problemMessage(problem: EditorProblem): string {
  switch (problem) {
    case "amount-invalid":
      return m.editor_problem_amount_invalid();
    case "amount-not-positive":
      return m.editor_problem_amount_not_positive();
    case "currency-mismatch":
      return m.editor_problem_currency_mismatch();
    case "received-missing":
      return m.editor_problem_received_missing();
    case "charged-missing":
      return m.editor_problem_charged_missing();
    case "account-missing":
      return m.editor_problem_account_missing();
    case "account-not-yours":
      return m.editor_problem_account_not_yours();
    case "person-missing":
      return m.editor_problem_person_missing();
    case "same-account":
      return m.editor_problem_same_account();
  }
}

/** The categories, or which way a debt goes: the same room for both. */
const categoriesBlock = "flex flex-col gap-1 py-1 max-sm:px-4 max-sm:py-3";
/** The amount every kind starts with: what the keypad types in first. */
const AMOUNT_ID = "editor-amount";
/** As many suggestions as the pills can ever show. */
const SUGGESTIONS = 8;
/** History older than a year no longer says what the reader buys: its votes have faded to nothing. */
const suggestionsSince = (now: Date) =>
  new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());

/** Whether a typed amount is a sum to work out rather than a plain number. */
const isExpression = (text: string) => /[+\-−*/×÷()]/.test(text.trim().replace(/^[-−]/, ""));

/**
 * The editor for the transaction `open` names, or a new one for "new": a copy of `copy` when it is
 * given, else on `account` (the account the screen is filtered to) or the usual one. With `plan`
 * it is the planned operation saved as a transaction: it starts from the plan's values and date,
 * and saving it marks the plan's occurrence processed in the same save.
 *
 * A new transaction starts in its amount. An existing one does too when the editor opens over the
 * screen as a sheet (`focusAmount`); in the pane beside the list, focus stays on the list, so J and
 * K keep moving through it.
 *
 * With `onSaved` a new transaction's editor stays: it has no close button, Esc leaves it be, and a
 * save hands the values to `onSaved` instead of closing, so the caller can start the next one
 * (the advanced Transactions view). `start` carries values into a new one, such as the kind,
 * accounts and date of the one saved before it.
 */
export function TransactionEditor({
  ledger,
  open,
  copy,
  plan,
  account,
  start,
  focusAmount = false,
  scan = false,
  onClose,
  onSaved,
}: {
  ledger: Ledger;
  open: string;
  copy?: string;
  /** The planned occurrence being saved as a transaction, and the transaction it plans. */
  plan?: { marker: ReminderMarker; transaction: Transaction };
  account?: string;
  start?: Partial<EditorValues>;
  focusAmount?: boolean;
  /** Starts on the receipt scanner; closing it leaves the form, to type instead. */
  scan?: boolean;
  onClose: () => void;
  onSaved?: (values: EditorValues) => void;
}) {
  const isNew = open === "new";
  const original = useTransaction(isNew ? undefined : open);
  const source = useTransaction(isNew ? copy : undefined);

  if (!isNew && original.data === undefined && !original.isPending) {
    return <Gone onClose={onClose} />;
  }
  if ((!isNew && original.isPending) || (copy && source.isPending)) return null;
  if (!isNew && original.data?.deleted) {
    return <Deleted transaction={original.data} onClose={onClose} />;
  }

  return (
    <EditorForm
      ledger={ledger}
      original={isNew ? undefined : original.data}
      source={plan?.transaction ?? source.data}
      planned={plan?.marker}
      account={account}
      start={start}
      focusAmount={(isNew && !scan) || focusAmount}
      scan={scan}
      onClose={onClose}
      onSaved={isNew ? onSaved : undefined}
    />
  );
}

// A transaction that is not there (an old link, or one the replica no longer holds) closes quietly: the list it belongs to is what the reader sees next.
function Gone({ onClose }: { onClose: () => void }) {
  // once, when it is found missing; the close handler is a new function on every render
  useEffect(() => onClose(), []);
  return null;
}

// A deleted transaction (opened from a list that shows deleted rows, or deleted on another device while
// open) is not edited: the pane says it counts in no total and offers Restore, which brings the
// editor back on it.
function Deleted({ transaction, onClose }: { transaction: Transaction; onClose: () => void }) {
  const restore = useRestoreTransaction();
  useHotkey(shortcuts.close, onClose);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 px-6 pt-5 pb-2 max-sm:px-4">
        <h2 className="mr-auto min-w-0 truncate type-title">{m.editor_title_edit()}</h2>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="quiet" size="icon-sm" aria-label={m.close()} onClick={onClose} />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipContent>{m.close()}</TooltipContent>
        </Tooltip>
      </div>
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TrashIcon />
          </EmptyMedia>
          <EmptyTitle>{m.editor_deleted_title()}</EmptyTitle>
          <EmptyDescription>{m.editor_deleted_description()}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            disabled={restore.isPending}
            onClick={() =>
              restore.mutateAsync(transaction).catch(() =>
                toast.add({
                  title: m.tx_restore_failed(),
                  description: m.editor_undone(),
                  type: "error",
                }),
              )
            }
          >
            <ArrowCounterClockwiseIcon data-icon="inline-start" />
            {m.tx_restore()}
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

// The editor (DESIGN.md, Editor): the kind is the title and its menu; an expense, income or debt
// leads with its amount, large and signed, then a stack of filled rows without labels over them
// (each named for screen readers); a transfer is its two accounts, each with its amount under it.
function EditorForm({
  ledger,
  original,
  source,
  planned,
  account,
  start,
  focusAmount,
  scan,
  onClose,
  onSaved,
}: {
  ledger: Ledger;
  original: Transaction | undefined;
  source: Transaction | undefined;
  planned: ReminderMarker | undefined;
  account: string | undefined;
  start: Partial<EditorValues> | undefined;
  focusAmount: boolean;
  scan: boolean;
  onClose: () => void;
  onSaved: ((values: EditorValues) => void) | undefined;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const hidden = useSelector(hiddenGroups.atom);
  const phone = useMediaQuery("(max-width: 639px)");
  // On a touch screen amounts are typed on the form's own keypad, under the fields and over Save,
  // where the system's would cover both. It is there while an amount is the last thing typed in
  // (`typing`, its field's id) and gives its room to the other rows once a text field is.
  const touch = useMediaQuery("(pointer: coarse)");
  const [typing, setTyping] = useState<string | null>(focusAmount ? AMOUNT_ID : null);
  const formRef = useRef<HTMLFormElement>(null);
  const keypad = touch && typing !== null;
  const typeAmount = (key: KeypadKey | "equals") => {
    // a change of kind can take the field away; every kind has the first one
    const field = (id: string) => formRef.current?.querySelector<HTMLInputElement>(`#${id}`);
    const input = field(typing ?? AMOUNT_ID) ?? field(AMOUNT_ID);
    if (!input) return;
    if (key !== "equals") return typeKey(input, key);
    const result = evaluateAmount(input.value);
    if (result !== null) replaceText(input, amountInputText(result, locale));
  };
  const caps = useShortcutCaps();
  const save = useSaveTransactionWithPayee();
  const savePlan = useSavePlan();
  // A new transaction can repeat: saving it starts a plan (lib/schedule.ts, repeatChanges). An
  // edit, or one recorded from a plan, already has its place in one or none.
  const [repeat, setRepeat] = useState<Repeat>("once");
  const deleteWithUndo = useDeleteWithUndo();
  const [dialog, setDialog] = useState<"delete" | "split" | "receipt" | "scan" | null>(
    scan ? "scan" : null,
  );

  const configured = useSelector(transactionAccount.atom);
  const initial = useMemo((): EditorValues => {
    if (original) return valuesOf(original, ledger, locale);
    // a plan keeps its own date; a duplicate starts as a copy dated today
    if (source && planned) return valuesOf(source, ledger, locale);
    if (source) return { ...valuesOf(source, ledger, locale), date: isoDate(new Date()) };
    return { ...newValues(ledger, account, undefined, configured), ...start };
    // the editor is keyed by what it opened; later data changes must not reset the form
  }, []);

  const form = useForm({
    defaultValues: initial,
    validators: {
      onSubmit: ({ value }) => {
        const result = toDraft(value, ledger);
        return result.ok
          ? undefined
          : { fields: { [result.field]: problemMessage(result.problem) } };
      },
    },
    onSubmit: ({ value }) => {
      const result = toDraft(value, ledger);
      if (!result.ok) return;
      // a name typed here becomes a payee record, saved with the row that names it
      const merchant = newPayee(value, initial, ledger.user.id) ?? undefined;
      const draft = merchant
        ? { ...result.draft, merchant: merchant.id, payee: merchant.title }
        : result.draft;
      const transaction = transactionFrom(draft, original, ledger.user.id);
      const onError = () =>
        toast.add({
          title: m.editor_save_failed(),
          description: m.editor_undone(),
          type: "error",
        });
      // saved here at once; ZenMoney is told in the background, and a refusal undoes it here too
      const today = isoDate(new Date());
      // a debt has no plan in this app, so it stays a transaction whatever its date
      const plannable = !isDebtKind(value.kind);
      const repeats = plannable && !original && !planned && repeat !== "once";
      const ahead = plannable && transaction.date > today;
      if (repeats || ahead) {
        savePlan.mutate(
          {
            ...(merchant && { merchant: [merchant] }),
            ...(repeats
              ? repeatChanges(transaction, repeat, today)
              : aheadChanges(transaction, today, planned, original)),
          },
          { onError },
        );
        // the list shows what was recorded; what is planned is in Plans
        toast.add({
          title: repeats ? m.editor_repeat_saved() : m.editor_planned_saved(),
          type: "success",
        });
      } else save.mutate({ transaction, merchant, planned }, { onError });
      if (onSaved) onSaved(value);
      else onClose();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const kind = values.kind;
  const debt = isDebtKind(kind);
  // a plan is an expense, income or transfer, as the plan editor writes it
  const canRepeat = !original && !planned && !debt;
  const instrumentOf = (accountId: string): InstrumentId =>
    ledger.accountsById.get(accountId)?.instrument ?? ledger.currency;
  const codeOf = (instrument: InstrumentId) => ledger.currencyOf(instrument).shortTitle;
  const cross = crossCurrency(values, ledger);
  const suggested = cross ? suggestedReceived(values, ledger) : null;
  // an expense or income paid in another currency is typed in it; the account's charge is its own row
  const opCurrency = originalCurrency(values, ledger);
  const amountInstrument = opCurrency ?? instrumentOf(values.account);
  const suggestedCharge = opCurrency !== null ? suggestedCharged(values, ledger) : null;
  const receipt = values.qrCode ? parseReceipt(values.qrCode) : null;
  // A new expense/income with a valid amount can be split straight from creation without saving first.
  const splitCandidate = useMemo(() => {
    if (original) return canSplit(original) ? original : null;
    if (kind !== "expense" && kind !== "income") return null;
    const result = toDraft(values, ledger);
    if (!result.ok) return null;
    const candidate = transactionFrom(result.draft, undefined, ledger.user.id);
    return canSplit(candidate) ? candidate : null;
  }, [original, kind, values, ledger]);
  // a saved row that cannot be shared out has no Split; a new one gets it with its amount
  // nor is one dated ahead: it is saved as a plan, which has no parts
  const offersSplit =
    (kind === "expense" || kind === "income") &&
    values.date <= isoDate(new Date()) &&
    (!original || splitCandidate !== null);
  // a split shares out the saved row, so it is offered for the receipt the row was saved with
  const savedReceipt = original?.qrCode ? parseReceipt(original.qrCode) : null;
  // Lent and Borrowed are offered when there is a debt account to write them to
  const kinds = debtAccountOf(ledger) ? [...EDITOR_KINDS, ...DEBT_KINDS] : EDITOR_KINDS;

  // An amount typed for an account in one currency means something else on an account in another:
  // the reader says it is right, or types the one that is, before it can be saved.
  const [typedIn, setTypedIn] = useState<InstrumentId | null>(null);
  const spentIn = kind === "transfer" ? instrumentOf(values.from) : amountInstrument;
  const unsure = typedIn !== null && typedIn !== spentIn && values.amount.trim() !== "";
  const keep = useRef<HTMLButtonElement>(null);
  const submit = () => (unsure ? keep.current?.focus() : void form.handleSubmit());
  const changeAccount = (field: "account" | "from", next: string) => {
    if (values.amount.trim() !== "") setTypedIn((current) => current ?? spentIn);
    // what the account was charged is in its currency: the rate suggests the new account's
    if (field === "account" && instrumentOf(next) !== instrumentOf(values.account))
      form.setFieldValue("charged", "");
    form.setFieldValue(field, next);
  };
  const changeAmount = (next: string) => {
    setTypedIn(null);
    form.setFieldValue("amount", next);
  };

  useHotkey(shortcuts.save, submit);
  useHotkey(shortcuts.close, onClose, { enabled: !onSaved });

  // a transfer needs two different accounts, so each side leaves out the other's pick
  const optionsFor = (current: string, receiving = false, other = "") =>
    accountOptions(ledger, current, m.tx_unknown_account(), receiving, usual).filter(
      (o) => o.value !== other || o.value === current,
    );
  // A refund is income in an expense category (`flowOf` nets it against that category), so a
  // refund offers expense categories. It starts on when the saved income already has one.
  const [refund, setRefund] = useState(
    () => categorySide(ledger.tagsById.get(values.categories[0] ?? "")) === "expense",
  );
  const isRefund = kind === "income" && refund;
  const side = isRefund ? "expense" : kind;
  const categories = useMemo(
    () => categoryOptions(ledger, side, values.categories, locale),
    [ledger, side, values.categories, locale],
  );

  // the pills under the amount: this reader's usual categories, re-ranked by what has been typed
  const now = useMemo(() => new Date(), []);
  const history = useTransactions({ from: isoDate(suggestionsSince(now)) }).data;
  // a shop's last receipt may be older than what the reader still buys
  const everything = useTransactions().data;
  const typed = evaluateAmount(values.amount);
  const [payeeQuery, setPayeeQuery] = useState("");
  const query = payeeQuery.trim();
  const payeeLabel = values.payee.startsWith("merchant:")
    ? ledger.merchantsById.get(values.payee.slice("merchant:".length))?.title
    : values.payee.slice("payee:".length);
  const context = useMemo(
    () => ({
      kind: side === "income" || side === "expense" ? side : ("debt" as const),
      amount: typed !== null && typed > 0 ? { units: typed, instrument: amountInstrument } : null,
      account: values.account,
      today: now,
    }),
    [side, typed, amountInstrument, values.account, now],
  );
  const suggestionPayee = query && query !== payeeLabel ? payeeValue.text(query) : values.payee;
  const likely = useMemo(
    () =>
      history && (side === "expense" || side === "income")
        ? suggestCategories(history, ledger, { ...context, payee: suggestionPayee }, SUGGESTIONS)
        : [],
    [history, ledger, side, context, suggestionPayee],
  );
  const category = values.categories[0];
  // what the reader keeps entering alike, offered to record again in one press
  const repeats = useMemo(
    () =>
      history && !original && !source && (kind === "expense" || kind === "income")
        ? repeatableEntries(history, ledger, { kind, units: typed, today: now }, 3)
        : [],
    [history, original, source, ledger, kind, typed, now],
  );
  /** Records `entry` again on the form's date, at once; the toast takes it back. */
  const recordAgain = (entry: Transaction) => {
    const value = { ...valuesOf(entry, ledger, locale), date: values.date, qrCode: "" };
    const result = toDraft(value, ledger);
    if (!result.ok) {
      toast.add({ title: problemMessage(result.problem), type: "error" });
      return;
    }
    const transaction = transactionFrom(result.draft, undefined, ledger.user.id);
    save.mutate(
      { transaction },
      {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      },
    );
    const shown = toast.add({
      title: m.editor_recorded_again(),
      type: "success",
      timeout: 10_000,
      actionProps: {
        children: m.undo(),
        onClick: () => {
          toast.close(shown);
          deleteWithUndo([transaction]);
        },
      },
    });
    if (onSaved) onSaved(value);
    else onClose();
  };
  // the accounts this payee or category usually goes through, for the account list to lead with
  const usual = useMemo(
    () =>
      history && (kind === "expense" || kind === "income")
        ? frequentAccounts(
            history,
            ledger,
            { kind, today: now },
            { payee: suggestionPayee, category },
          )
        : [],
    [history, ledger, kind, now, suggestionPayee, category],
  );
  const scores = useMemo(
    () => payeeScores(history ?? [], ledger, context, category),
    [history, ledger, context, category],
  );
  const today = isoDate(now);
  const yesterday = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const payees = useMemo(() => {
    const list = ledger.merchants
      .map((merchant) => ({ value: payeeValue.merchant(merchant.id), label: merchant.title }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
    if (values.payee.startsWith("payee:")) {
      list.unshift({ value: values.payee, label: values.payee.slice("payee:".length) });
    }
    return list;
  }, [ledger, values.payee, locale]);

  // The payee list as the reader types. A payee is found by its name first, then by how the bank
  // words it on its transactions; a name that is neither is offered as a new one, last, so Enter
  // takes a match. With nothing typed the ones that fit the kind come first: people owed for a
  // debt, everyone else otherwise.
  const { usage } = useMerchantUsage(ledger);
  const usageOf = (value: string) =>
    value.startsWith("merchant:") ? usage.get(value.slice("merchant:".length)) : undefined;
  /** A payee only ever named on debts, or a name typed for one: drawn as a person. */
  const isPerson = (value: string) => {
    const used = usageOf(value);
    return used ? used.person && !used.place : debt;
  };
  const payeeItems = useMemo(() => {
    // The field displays the selected name until the reader types over it.
    const folded = foldPayee(query);
    const words = query === payeeLabel ? [] : folded.split(" ").filter(Boolean);
    const score = (value: string) => scores.get(value.slice("merchant:".length)) ?? 0;
    const byScore = (a: string, b: string) => score(b) - score(a);
    if (words.length === 0) {
      // Keep the current payee first, then favor the payees that fit this transaction.
      const fits = (value: string) =>
        !value.startsWith("merchant:") ||
        (debt ? usageOf(value)?.person === true : !isPerson(value));
      return payees
        .map((p) => p.value)
        .sort(
          (a, b) =>
            Number(b === values.payee) - Number(a === values.payee) ||
            Number(fits(b)) - Number(fits(a)) ||
            byScore(a, b),
        );
    }
    const matches = payees
      .flatMap((p) => {
        const rank = payeeMatch(p.label, usageOf(p.value), words);
        if (rank === null) return [];
        return [{ value: p.value, rank, exact: foldPayee(p.label) === folded }];
      })
      .sort(
        (a, b) => Number(b.exact) - Number(a.exact) || a.rank - b.rank || byScore(a.value, b.value),
      );
    const matched = matches.map((match) => match.value);
    return matches[0]?.exact ? matched : [...matched, payeeValue.text(query)];
  }, [payees, query, payeeLabel, values.payee, usage, debt, scores]);
  // the seller a receipt names, by its legal name; the items under the form come with it
  const seller = useReceiptDetails(receipt?.code ?? null).data?.payee?.trim();
  /** One-tap suggested payee when the field is blank: a receipt's seller, else the likeliest here. */
  const suggestedPayee = useMemo(() => {
    if (debt || values.payee || query) return null;
    if (receipt) {
      if (!seller) return null;
      const known = payees.find((p) => foldPayee(p.label) === foldPayee(seller));
      return known ?? { value: payeeValue.text(seller), label: seller };
    }
    const top = payeeItems.find(
      (id) => id.startsWith("merchant:") && (scores.get(id.slice("merchant:".length)) ?? 0) > 0,
    );
    return top ? { value: top, label: labelOf(payees, top) } : null;
  }, [debt, values.payee, query, receipt, seller, payeeItems, scores, payees]);

  /** The website a payee option's logo comes from: the record's, or one a typed text names. */
  const payeeDomain = (value: string) =>
    value.startsWith("merchant:") ? usageOf(value)?.domain : websiteDomain(labelOf(payees, value));

  /** What the edit leaves on an account, muted at its row's end; dots when its group is hidden. */
  const balanceAfterOn = (accountId: string) => {
    const account = ledger.accountsById.get(accountId);
    if (!account) return null;
    // a phone's row always says what is on the account, before there is an amount too
    const after =
      balanceAfter(account, values, original, ledger) ??
      (phone ? money(account.balance, account.instrument) : null);
    if (!after) return null;
    const isHidden = hidden.includes(accountGroup(account));
    return (
      <span className="ml-auto shrink-0 pl-2">
        <span className="sr-only">{m.editor_balance_after()} </span>
        <Amount
          value={after}
          currency={ledger.currencyOf(account.instrument)}
          tone={after.units < 0 && !isHidden ? "negative" : "muted"}
          size={phone ? "body" : "label"}
          hidden={isHidden}
        />
      </span>
    );
  };

  /** "= 1 900 ₸" under an amount while it is a sum to work out. */
  const resultOf = (text: string, instrument: InstrumentId, id: string) => {
    const units = evaluateAmount(text);
    if (!isExpression(text) || units === null) return null;
    return (
      <FieldDescription id={id} className="text-center">
        ={" "}
        <Amount
          value={{ units, instrument }}
          currency={ledger.currencyOf(instrument)}
          tone="muted"
          size="label"
        />
      </FieldDescription>
    );
  };

  const swapAccounts = () => {
    form.setFieldValue("from", values.to);
    form.setFieldValue("to", values.from);
    if (cross && values.received.trim() !== "") {
      form.setFieldValue("amount", values.received);
      form.setFieldValue("received", values.amount);
    }
  };

  // the rate a cross-currency transfer implies, from the two amounts as typed
  const rate = (() => {
    if (!cross) return null;
    const sent = evaluateAmount(values.amount);
    const received = evaluateAmount(values.received);
    if (sent === null || received === null) return null;
    const quote = impliedQuote(
      { units: sent, instrument: instrumentOf(values.from) },
      { units: received, instrument: instrumentOf(values.to) },
    );
    if (!quote) return null;
    const text = (money: typeof quote.value) =>
      formatMoney(money, ledger.currencyOf(money.instrument), locale, { format });
    return m.editor_rate({ quantity: text(quote.quantity), value: text(quote.value) });
  })();

  const unsureProps = {
    amount:
      typed === null
        ? values.amount
        : formatMoney({ units: typed, instrument: spentIn }, ledger.currencyOf(spentIn), locale, {
            format,
          }),
    currency: codeOf(spentIn),
    onKeep: () => setTypedIn(null),
  };
  // a row of the form: filled, in a stack; on a phone full width, with a line between
  const row = phone ? "row" : "filled";

  /** The amount's currency: on an expense or income a button, for a purchase in another one. */
  const currencyOfAmount =
    kind === "expense" || kind === "income" ? (
      <form.Field name="currency">
        {(field) => (
          <CurrencyPicker
            ledger={ledger}
            account={instrumentOf(values.account)}
            value={spentIn}
            onValueChange={(instrument) => {
              // the amount was typed knowing the currency it is now said to be in
              setTypedIn(null);
              field.handleChange(
                instrument === instrumentOf(values.account) ? "" : String(instrument),
              );
            }}
          />
        )}
      </form.Field>
    ) : (
      codeOf(spentIn)
    );

  const errorOf = (errors: readonly unknown[]) => errors.find((e) => typeof e === "string");

  const kindField = (
    <form.Field name="kind">
      {(field) => (
        <EditorKind
          value={field.state.value}
          kinds={kinds}
          onValueChange={field.handleChange}
          variant={phone ? "pill" : "outline"}
          className="w-full"
        />
      )}
    </form.Field>
  );
  // the amount over the rest of the form; on a wide screen a transfer has its amounts in rows
  const amountField = (
    <>
      <form.Field name="amount">
        {(field) => {
          const error = errorOf(field.state.meta.errors);
          return (
            <Field
              data-invalid={error ? true : undefined}
              className="relative items-center py-3 pointer-coarse:py-5"
            >
              <FieldLabel htmlFor={AMOUNT_ID} className="sr-only">
                {m.editor_amount()}
              </FieldLabel>
              {/* an error reddens the message, not the buttons beside the amount */}
              <div className="relative text-foreground max-sm:px-9">
                {phone && kind === "transfer" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    aria-label={m.editor_swap()}
                    className="absolute inset-y-0 -left-3 my-auto"
                    onClick={swapAccounts}
                  >
                    <ArrowsDownUpIcon />
                  </Button>
                )}
                {phone && offersSplit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    aria-label={m.split_action()}
                    disabled={!splitCandidate || unsure}
                    className="absolute inset-y-0 -left-3 my-auto"
                    onClick={() => setDialog("split")}
                  >
                    <ArrowsSplitIcon />
                  </Button>
                )}
                <AmountInput
                  id={AMOUNT_ID}
                  // the first thing to type when the editor opens
                  autoFocus={focusAmount}
                  inputMode={touch ? "none" : "decimal"}
                  currency={currencyOfAmount}
                  placeholder="0"
                  value={field.state.value}
                  onChange={(event) => changeAmount(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={error ? true : undefined}
                  aria-describedby="editor-amount-result"
                />
              </div>
              {/* on a touch screen the line under the amount is always kept, so the rows
                          below do not move as a sum is typed */}
              <div className="empty:hidden pointer-coarse:absolute pointer-coarse:inset-x-0 pointer-coarse:-bottom-0.5 pointer-coarse:flex pointer-coarse:justify-center">
                {error ? (
                  <FieldError className="text-center text-xs">{error}</FieldError>
                ) : (
                  resultOf(field.state.value, spentIn, "editor-amount-result")
                )}
              </div>
            </Field>
          );
        }}
      </form.Field>
      {repeats.length > 0 && (
        <div
          role="group"
          aria-label={m.editor_record_again()}
          className="flex flex-wrap justify-center gap-1 pb-1"
        >
          {repeats.map((entry) => {
            const paid = shownAmount(entry, kind === "income" ? "income" : "expense");
            const name =
              labelOf(payees, payeeOf(entry, ledger)) ||
              ledger.tagsById.get(entry.tag?.[0] ?? "")?.title;
            return (
              <Button
                key={entry.id}
                type="button"
                variant="outline"
                size="sm"
                className="max-w-full"
                onClick={() => recordAgain(entry)}
              >
                <RepeatIcon data-icon="inline-start" />
                <Amount value={paid} currency={ledger.currencyOf(paid.instrument)} size="label" />
                <span className="truncate">{name}</span>
              </Button>
            );
          })}
        </div>
      )}
    </>
  );
  const accountFields = (
    <Fragment key="account">
      <form.Field name="account">
        {(field) => (
          <EditorAccount
            id="editor-account"
            label={m.editor_account()}
            options={optionsFor(field.state.value)}
            value={field.state.value}
            onValueChange={(next) => changeAccount("account", next)}
            error={errorOf(field.state.meta.errors)}
          >
            {balanceAfterOn(field.state.value)}
          </EditorAccount>
        )}
      </form.Field>

      {unsure && (
        <div className="max-sm:p-2">
          <Unsure ref={keep} {...unsureProps} />
        </div>
      )}

      {/* paid in another currency: what the account itself was charged or credited */}
      {opCurrency !== null && (
        <form.Field name="charged">
          {(field) => {
            const error = errorOf(field.state.meta.errors);
            const code = codeOf(instrumentOf(values.account));
            return (
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="editor-charged" className="sr-only">
                  {kind === "income"
                    ? m.editor_charged_income({ currency: code })
                    : m.editor_charged_expense({ currency: code })}
                </FieldLabel>
                <AmountRow
                  touch={touch}
                  variant={row}
                  id="editor-charged"
                  lead={kind === "income" ? m.editor_credited() : m.editor_charged()}
                  code={code}
                  placeholder={
                    suggestedCharge ? amountInputText(suggestedCharge.units, locale) : undefined
                  }
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  invalid={Boolean(error)}
                />
                {error && <FieldError>{error}</FieldError>}
              </Field>
            );
          }}
        </form.Field>
      )}
    </Fragment>
  );
  const categoriesField = (
    <Fragment key="categories">
      {debt ? (
        <form.Field name="kind">
          {(field) => (
            <div className={categoriesBlock}>
              {!phone && (
                <div className="flex min-h-control-sm items-center">
                  <span className="type-label text-muted-foreground">{m.editor_debt()}</span>
                </div>
              )}
              <EditorDebtSide value={kind} onValueChange={field.handleChange} phone={phone} />
            </div>
          )}
        </form.Field>
      ) : (
        <form.Field name="categories">
          {(field) => (
            <div className={categoriesBlock}>
              {/* a phone's pills need no heading; their Split is beside the amount */}
              {!phone && (
                <div className="flex min-h-control-sm items-center justify-between">
                  <span className="type-label text-muted-foreground">{m.editor_category()}</span>
                  {offersSplit && (
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      disabled={!splitCandidate || unsure}
                      className="-mr-2"
                      onClick={() => setDialog("split")}
                    >
                      <ArrowsSplitIcon data-icon="inline-start" />
                      {m.split_action()}
                    </Button>
                  )}
                </div>
              )}
              <EditorCategories
                ledger={ledger}
                options={categories}
                suggested={likely}
                value={field.state.value}
                side={side === "income" ? "income" : "expense"}
                refundSwitch={{
                  mode: isRefund ? "refund" : kind === "income" ? "income" : "expense",
                  onModeChange: (next) => {
                    if (next === "refund") {
                      if (kind !== "income") form.setFieldValue("kind", "income");
                      setRefund(true);
                      if (kind === "income" && !refund) field.handleChange([]);
                    } else if (next === "expense") {
                      setRefund(false);
                      if (kind !== "expense") form.setFieldValue("kind", "expense");
                    } else {
                      setRefund(false);
                      if (kind !== "income") form.setFieldValue("kind", "income");
                      if (refund) field.handleChange([]);
                    }
                  },
                }}
                phone={phone}
                onBrowse={() => setTyping(null)}
                onValueChange={field.handleChange}
              />
            </div>
          )}
        </form.Field>
      )}
    </Fragment>
  );

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col "
      aria-label={original ? m.editor_title_edit() : m.editor_title_new()}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onFocus={({ target }) => {
        if (target instanceof HTMLInputElement && target.inputMode === "none") setTyping(target.id);
        // an aria-hidden input is a select's own, not one to type in
        else if (target.matches("input:not([aria-hidden]), textarea")) setTyping(null);
      }}
    >
      <div className="flex items-center gap-1 px-6 pt-5 pb-2 max-sm:px-1 max-sm:pt-1 max-sm:pb-1">
        {/* the head names the editor and holds its menu and close; the kind is the form's first
            field. A phone's is Back and Save, as a screen of its own. */}
        {phone && (
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={m.close()}
            onClick={onClose}
          >
            <ArrowLeftIcon />
          </Button>
        )}
        <h2 className={phone ? "sr-only" : "mr-auto min-w-0 truncate type-title"}>
          {original ? m.editor_title_edit() : m.editor_title_new()}
        </h2>
        {phone && <span className="flex-1" />}
        {original && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="quiet" size="icon-sm" aria-label={m.editor_more()} />
              }
            >
              <DotsThreeVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              {/* a copy is another place to go, so it is a link: it opens in a new tab too */}
              <DropdownMenuItem
                render={
                  <Link
                    to="/transactions"
                    search={(prev) => ({
                      ...prev,
                      open: "new",
                      copy: original.id,
                    })}
                  />
                }
              >
                <CopyIcon />
                {m.editor_duplicate()}
              </DropdownMenuItem>
              {/* the row menu's filters: the list narrowed to this payee, category or account */}
              <DropdownMenuSeparator />
              {filtersOf(original, ledger).map((filter) => (
                <DropdownMenuItem
                  key={`${filter.key}:${filter.value}`}
                  render={
                    <Link
                      to="/transactions"
                      search={(prev) => ({
                        ...prev,
                        ...onlyFilter(filter),
                        open: undefined,
                        copy: undefined,
                      })}
                    />
                  }
                >
                  <FunnelSimpleIcon />
                  {filter.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
                <TrashIcon />
                {m.editor_delete()}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {phone && (
          <Button type="submit" variant="ghost" size="lg" disabled={save.isPending}>
            {m.editor_save()}
          </Button>
        )}
        {!phone && !onSaved && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-sm"
                  aria-label={m.close()}
                  onClick={onClose}
                />
              }
            >
              <XIcon />
            </TooltipTrigger>
            <TooltipContent>{m.close()}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* a phone keeps the amount in view over the rows that scroll */}
      {phone && (
        <div className="flex flex-col gap-1 border-b px-4 pb-1">
          {kindField}
          {amountField}
        </div>
      )}

      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-3 max-sm:px-0 max-sm:pt-0",
          !keypad && "max-sm:pb-[env(safe-area-inset-bottom)]",
        )}
      >
        <FieldGroup
          className={
            phone
              ? "gap-0 divide-y border-b [&_[data-slot=field-error]]:px-4 [&_[data-slot=field-error]]:pb-2"
              : "gap-2"
          }
        >
          {!phone && kindField}
          {kind === "transfer" ? (
            <>
              <form.Field name="from">
                {(field) => (
                  <EditorAccount
                    id="editor-from"
                    label={m.editor_from()}
                    options={optionsFor(field.state.value, false, values.to)}
                    value={field.state.value}
                    onValueChange={(next) => changeAccount("from", next)}
                    error={errorOf(field.state.meta.errors)}
                  >
                    {balanceAfterOn(field.state.value)}
                  </EditorAccount>
                )}
              </form.Field>
              {!phone && (
                <form.Field name="amount">
                  {(field) => {
                    const error = errorOf(field.state.meta.errors);
                    return (
                      <Field data-invalid={error ? true : undefined}>
                        <FieldLabel htmlFor={AMOUNT_ID} className="sr-only">
                          {m.editor_amount_sent()}
                        </FieldLabel>
                        <AmountRow
                          touch={touch}
                          variant={row}
                          id={AMOUNT_ID}
                          code={codeOf(instrumentOf(values.from))}
                          autoFocus={focusAmount}
                          value={field.state.value}
                          onChange={changeAmount}
                          onBlur={field.handleBlur}
                          invalid={Boolean(error)}
                        />
                        {error ? (
                          <FieldError>{error}</FieldError>
                        ) : (
                          resultOf(
                            field.state.value,
                            instrumentOf(values.from),
                            "editor-amount-result",
                          )
                        )}
                      </Field>
                    );
                  }}
                </form.Field>
              )}

              {unsure && (
                <div className="max-sm:p-2">
                  <Unsure ref={keep} {...unsureProps} />
                </div>
              )}

              {!phone && (
                <div className="flex justify-center">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          aria-label={m.editor_swap()}
                          onClick={swapAccounts}
                        />
                      }
                    >
                      <ArrowDownIcon />
                    </TooltipTrigger>
                    <TooltipContent>{m.editor_swap()}</TooltipContent>
                  </Tooltip>
                </div>
              )}

              <form.Field name="to">
                {(field) => (
                  <EditorAccount
                    id="editor-to"
                    label={m.editor_to()}
                    options={optionsFor(field.state.value, true, values.from)}
                    value={field.state.value}
                    onValueChange={(next) => {
                      // what arrived was in the other account's currency
                      if (instrumentOf(next) !== instrumentOf(field.state.value))
                        form.setFieldValue("received", "");
                      field.handleChange(next);
                    }}
                    error={errorOf(field.state.meta.errors)}
                  >
                    {balanceAfterOn(field.state.value)}
                  </EditorAccount>
                )}
              </form.Field>
              {/* between currencies what arrived is its own amount; else it is the amount sent */}
              {(!phone || cross) && (
                <form.Field
                  key={cross ? "received" : "amount"}
                  name={cross ? "received" : "amount"}
                >
                  {(field) => {
                    const error = cross ? errorOf(field.state.meta.errors) : undefined;
                    return (
                      <Field data-invalid={error ? true : undefined}>
                        <FieldLabel htmlFor="editor-received" className="sr-only">
                          {m.editor_amount_received()}
                        </FieldLabel>
                        <AmountRow
                          touch={touch}
                          variant={row}
                          id="editor-received"
                          lead={phone ? m.editor_credited() : undefined}
                          code={codeOf(instrumentOf(values.to))}
                          placeholder={
                            suggested ? amountInputText(suggested.units, locale) : undefined
                          }
                          value={field.state.value}
                          onChange={cross ? field.handleChange : changeAmount}
                          onBlur={field.handleBlur}
                          invalid={Boolean(error)}
                        />
                        {error ? (
                          <FieldError>{error}</FieldError>
                        ) : (
                          cross &&
                          resultOf(
                            field.state.value,
                            instrumentOf(values.to),
                            "editor-received-result",
                          )
                        )}
                      </Field>
                    );
                  }}
                </form.Field>
              )}
            </>
          ) : (
            <>
              {!phone && amountField}

              {/* the account decides the currency, so it is first; a phone, where the amount and the
                  categories are what is pressed most, has it under them */}
              {phone ? [categoriesField, accountFields] : [accountFields, categoriesField]}
            </>
          )}

          <form.Field name="date">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-date" className="sr-only">
                  {m.editor_date()}
                </FieldLabel>
                <DatePicker
                  id="editor-date"
                  variant={row}
                  // an opening amount has no date: not 1 January 1970, and a calendar on today
                  value={
                    isUndated({ date: field.state.value }) ? undefined : dateOf(field.state.value)
                  }
                  placeholder={m.editor_no_date()}
                  onValueChange={(date) => field.handleChange(isoDate(date))}
                  // one press for the other day most entries are for; gone once it is the date
                  action={
                    field.state.value !== yesterday
                      ? {
                          label: m.editor_yesterday(),
                          onClick: () => field.handleChange(yesterday),
                        }
                      : phone
                        ? { label: m.period_today(), onClick: () => field.handleChange(today) }
                        : undefined
                  }
                  label={
                    !phone
                      ? undefined
                      : field.state.value === today
                        ? m.period_today()
                        : field.state.value === yesterday
                          ? m.editor_yesterday()
                          : undefined
                  }
                >
                  {/* ZenMoney keeps a day, not a time: the time is when the row was made */}
                  {original && !phone && formatTime(original.created, locale)}
                </DatePicker>
              </Field>
            )}
          </form.Field>

          {kind !== "transfer" && (
            <form.Field name="payee">
              {(field) => {
                const error = errorOf(field.state.meta.errors);
                const Icon = debt ? UserIcon : StorefrontIcon;
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="editor-payee" className="sr-only">
                      {debt ? m.editor_person() : m.editor_payee()}
                    </FieldLabel>
                    <Combobox
                      items={payeeItems}
                      // the list above is already the answer to what was typed
                      filter={null}
                      itemToStringLabel={(value: string) => labelOf(payees, value)}
                      value={field.state.value || null}
                      onValueChange={(next: string | null) => field.handleChange(next ?? "")}
                      onInputValueChange={setPayeeQuery}
                    >
                      <ComboboxInput
                        id="editor-payee"
                        variant={row}
                        showTrigger={!phone}
                        placeholder={
                          phone
                            ? debt
                              ? m.editor_person()
                              : m.editor_payee()
                            : kind === "lent"
                              ? m.editor_person_lent()
                              : kind === "borrowed"
                                ? m.editor_person_borrowed()
                                : kind === "income"
                                  ? m.editor_payer_placeholder()
                                  : m.editor_payee_placeholder()
                        }
                        showClear={Boolean(field.state.value)}
                        aria-invalid={error ? true : undefined}
                        className="w-full"
                      >
                        <InputGroupAddon>
                          <MerchantLogo
                            domain={payeeDomain(field.state.value)}
                            className={phone ? "size-5" : "size-4"}
                          >
                            <Icon />
                          </MerchantLogo>
                        </InputGroupAddon>
                        {suggestedPayee && (
                          <InputGroupAddon align="inline-end">
                            <InputGroupButton
                              type="button"
                              size={phone ? "row" : "xs"}
                              className="max-w-48"
                              onClick={() => field.handleChange(suggestedPayee.value)}
                            >
                              <span className="truncate">{suggestedPayee.label}</span>
                            </InputGroupButton>
                          </InputGroupAddon>
                        )}
                        {/* a receipt says where and how much, so its scan is at the payee's end */}
                        {!debt && !receipt && (
                          <InputGroupAddon align="inline-end">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <InputGroupButton
                                    size={phone ? "icon-lg" : "icon-sm"}
                                    aria-label={m.receipt_scan()}
                                    onClick={() => setDialog("scan")}
                                  />
                                }
                              >
                                <QrCodeIcon />
                              </TooltipTrigger>
                              <TooltipContent>{m.receipt_scan()}</TooltipContent>
                            </Tooltip>
                          </InputGroupAddon>
                        )}
                      </ComboboxInput>
                      <ComboboxContent>
                        <ComboboxEmpty>{m.editor_payee_empty()}</ComboboxEmpty>
                        <ComboboxList>
                          {(value: string) =>
                            payees.some((p) => p.value === value) ? (
                              <ComboboxItem key={value} value={value}>
                                <MerchantGlyph
                                  domain={payeeDomain(value)}
                                  person={isPerson(value)}
                                />
                                {labelOf(payees, value)}
                              </ComboboxItem>
                            ) : (
                              <ComboboxItem key={value} value={value}>
                                <span className="flex size-chip-sm shrink-0 items-center justify-center">
                                  <PlusIcon />
                                </span>
                                {m.editor_payee_new({ name: labelOf(payees, value) })}
                              </ComboboxItem>
                            )
                          }
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                );
              }}
            </form.Field>
          )}

          <form.Field name="comment">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-comment" className="sr-only">
                  {m.editor_comment()}
                </FieldLabel>
                <InputGroup variant={row}>
                  <InputGroupTextarea
                    id="editor-comment"
                    rows={1}
                    placeholder={phone ? m.editor_comment() : m.editor_comment_placeholder()}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  <InputGroupAddon>
                    <ChatTextIcon />
                  </InputGroupAddon>
                </InputGroup>
              </Field>
            )}
          </form.Field>

          {receipt && (
            <div className="mt-2 flex flex-col gap-2 rounded-2xl bg-muted p-4 max-sm:mt-0 max-sm:rounded-none max-sm:bg-transparent">
              <div className="flex items-center gap-3">
                <ReceiptIcon className="size-5 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body text-foreground">{m.receipt_title()}</span>
                  <span className="type-label text-muted-foreground">
                    {[receipt.date && formatDate(receipt.date, locale), receipt.time]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
                <form.Field name="qrCode">
                  {(field) => (
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-sm"
                      aria-label={m.receipt_remove()}
                      onClick={() => field.handleChange("")}
                    >
                      <XIcon />
                    </Button>
                  )}
                </form.Field>
              </div>
              <ReceiptItems code={receipt.code} ledger={ledger} instrument={amountInstrument} />
              <div className="flex flex-wrap gap-2">
                {receipt.url &&
                  (receiptFrameUrl(receipt) ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setDialog("receipt")}
                    >
                      <ReceiptIcon data-icon="inline-start" />
                      {m.receipt_open()}
                    </Button>
                  ) : (
                    <ReceiptFrame receipt={receipt} />
                  ))}
              </div>
            </div>
          )}

          {/* the rarest choice, so the last row */}
          {canRepeat && (
            <Field>
              <FieldLabel htmlFor="editor-repeat" className="sr-only">
                {m.plan_repeat()}
              </FieldLabel>
              <Select
                items={REPEATS.map((r) => ({ value: r, label: repeatLabel[r]() }))}
                value={repeat}
                onValueChange={(next: Repeat | null) => next && setRepeat(next)}
              >
                <SelectTrigger id="editor-repeat" variant={row} className="w-full">
                  <SelectValue>
                    {(value: Repeat) => (
                      <>
                        <RepeatIcon />
                        {repeatLabel[value]()}
                      </>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {REPEATS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {repeatLabel[r]()}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </FieldGroup>

        {(original || rate) && (
          <div className="flex flex-col items-center gap-0.5 pt-5 text-center type-label font-normal text-muted-foreground">
            {original && (
              <p>{m.editor_created({ when: formatDateTime(original.created, locale) })}</p>
            )}
            {original && original.changed !== original.created && (
              <p>{m.editor_updated({ when: formatDateTime(original.changed, locale) })}</p>
            )}
            {rate && <p className="tabular-nums">{rate}</p>}
          </div>
        )}
      </div>

      {!phone && (
        <div className="px-6 pt-3 pb-5">
          <Button type="submit" className="w-full" disabled={save.isPending}>
            {save.isPending && <Spinner data-icon="inline-start" />}
            {m.editor_save()}
            <ShortcutKeys keys={caps(shortcuts.save)} />
          </Button>
        </div>
      )}
      {keypad && (
        <Keypad
          decimalMark={decimalMark(locale)}
          onKey={typeAmount}
          onEquals={() => typeAmount("equals")}
          onHide={() => setTyping(null)}
          className="pb-[env(safe-area-inset-bottom)]"
        />
      )}

      {original && (
        <>
          <AlertDialog
            open={dialog === "delete"}
            onOpenChange={(next) => setDialog(next ? "delete" : null)}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{m.editor_delete_title()}</AlertDialogTitle>
                <AlertDialogDescription>{m.editor_delete_description()}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    deleteWithUndo([original]);
                    onClose();
                  }}
                >
                  {m.editor_delete()}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
      {splitCandidate && (
        <SplitDialog
          ledger={ledger}
          transaction={splitCandidate}
          receipt={original ? savedReceipt : receipt}
          open={dialog === "split"}
          onOpenChange={(next) => setDialog(next ? "split" : null)}
          onDone={() => {
            if (onSaved && !original) onSaved(values);
            else onClose();
          }}
        />
      )}
      {receipt && (
        <ReceiptDialog
          receipt={receipt}
          open={dialog === "receipt"}
          onOpenChange={(next) => setDialog(next ? "receipt" : null)}
        />
      )}
      <ReceiptScanner
        open={dialog === "scan"}
        onOpenChange={(next) => setDialog(next ? "scan" : null)}
        onScan={(scanned) => {
          // the receipt states what was paid and when; the reader can still change both
          form.setFieldValue("qrCode", scanned.code);
          if (scanned.total !== null)
            form.setFieldValue("amount", amountInputText(scanned.total, locale));
          if (scanned.date !== null) form.setFieldValue("date", scanned.date);
          // a shop scanned before keeps the name it was given then; one already chosen here stays
          const before = values.payee ? null : sameRegister(scanned, everything ?? []);
          if (before) form.setFieldValue("payee", payeeOf(before, ledger));
          setDialog(null);
        }}
      />
    </form>
  );
}

/**
 * An amount typed for an account in one currency, now on an account in another (DESIGN.md, Editor):
 * kept only once the reader says so. Typing another amount, or going back, answers it too.
 */
function Unsure({
  ref,
  amount,
  currency,
  onKeep,
}: {
  ref: React.Ref<HTMLButtonElement>;
  amount: string;
  currency: string;
  onKeep: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-2xl bg-caution/12 py-2 pr-2 pl-4 type-label text-foreground"
    >
      <span className="min-w-0 flex-1">{m.editor_amount_unsure({ currency, amount })}</span>
      <Button ref={ref} type="button" variant="secondary" size="sm" onClick={onKeep}>
        {m.editor_amount_keep()}
      </Button>
    </div>
  );
}

/**
 * The amount's currency as a button beside it, to say a purchase was in another than the account's,
 * such as $100 on a tenge card. Searchable, since ZenMoney knows every currency; the account's
 * comes first and is the way back, then those of the reader's accounts.
 */
function CurrencyPicker({
  ledger,
  account,
  value,
  onValueChange,
}: {
  ledger: Ledger;
  account: InstrumentId;
  value: InstrumentId;
  onValueChange: (instrument: InstrumentId) => void;
}) {
  const locale = useSelector(localeAtom);
  const items = useMemo(() => {
    const used = new Set(ledger.accounts.map((a) => a.instrument));
    const rank = (id: number) => (id === account ? 0 : used.has(id) ? 1 : 2);
    return [...ledger.instruments.values()]
      .sort((a, b) => rank(a.id) - rank(b.id) || a.shortTitle.localeCompare(b.shortTitle, locale))
      .map((i) => i.id);
  }, [ledger, account, locale]);
  const short = (id: number) => ledger.instruments.get(id)?.shortTitle ?? "";

  return (
    <Combobox
      items={items}
      itemToStringLabel={(id: number) => `${short(id)} ${ledger.instruments.get(id)?.title ?? ""}`}
      value={value}
      onValueChange={(next: number | null) => next !== null && onValueChange(next)}
    >
      <ComboboxTrigger
        aria-label={m.editor_currency_current({ currency: short(value) })}
        className="inline-flex items-center gap-1 rounded-2xl outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground"
      >
        {short(value)}
      </ComboboxTrigger>
      {/* the amount is what comes next, and on a touch screen its keypad comes back with it */}
      <ComboboxContent
        align="end"
        className="w-72"
        finalFocus={() => document.getElementById(AMOUNT_ID)}
      >
        <ComboboxInput showTrigger={false} placeholder={m.editor_currency()} />
        <ComboboxEmpty>{m.editor_currency_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(id: number) => (
            <ComboboxItem key={id} value={id}>
              <span className="w-12 shrink-0 font-medium">{short(id)}</span>
              <span className="truncate text-muted-foreground">
                {ledger.instruments.get(id)?.title}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** An amount in a row: typed with math, its currency's code at the end, an optional word before it. */
function AmountRow({
  id,
  code,
  lead,
  value,
  onChange,
  onBlur,
  invalid,
  placeholder,
  autoFocus,
  touch,
  variant,
}: {
  id: string;
  code: string;
  lead?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  invalid: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  /** Typed on the form's keypad, not the system's. */
  touch: boolean;
  variant: "filled" | "row";
}) {
  return (
    <InputGroup variant={variant}>
      {lead && (
        <InputGroupAddon>
          <InputGroupText>{lead}</InputGroupText>
        </InputGroupAddon>
      )}
      <InputGroupInput
        id={id}
        inputMode={touch ? "none" : "decimal"}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "0"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={invalid ? true : undefined}
        className="tabular-nums"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{code}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * An account select with its label over it, for the plan editor's labelled form (`/plan`). The
 * transaction editor's own rows are `EditorAccount`.
 */
export function AccountField({
  id,
  label,
  accounts,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  accounts: readonly Account[];
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={accounts.map((account) => ({ value: account.id, label: account.title }))}
        value={value || null}
        onValueChange={(next: string | null) => onChange(next ?? "")}
      >
        <SelectTrigger id={id} aria-invalid={error ? true : undefined} className="w-full">
          {/* the chosen account with its mark, as the open list shows it */}
          <SelectValue className={value ? "-ml-1.5" : undefined}>
            {(selected: string | null) => {
              const account = accounts.find((a) => a.id === selected);
              if (!account) return m.editor_account_placeholder();
              return (
                <>
                  <AccountGlyph account={account} savings={accountGroup(account) === "savings"} />
                  <span className="truncate">{account.title}</span>
                </>
              );
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                <AccountGlyph account={account} savings={accountGroup(account) === "savings"} />
                {account.title}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

const repeatLabel: Record<Repeat, () => string> = {
  once: m.editor_repeat_never,
  day: m.plan_repeat_day,
  week: m.plan_repeat_week,
  month: m.plan_repeat_month,
  year: m.plan_repeat_year,
};

interface Option {
  value: string;
  label: string;
}

/** An option's label; a payee typed by hand (`payee:<text>`) is its own text. */
const labelOf = (options: readonly Option[], value: string) =>
  options.find((option) => option.value === value)?.label ??
  (value.startsWith("payee:") ? value.slice("payee:".length) : "");
