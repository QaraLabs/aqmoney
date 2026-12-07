import {
  ArrowUUpLeftIcon,
  ArrowsDownUpIcon,
  MagnifyingGlassIcon,
  ReceiptIcon,
  TrayIcon,
  StorefrontIcon,
  TagIcon,
  WalletIcon,
  XIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useLayoutEffect, useRef, useState } from "react";

import {
  FilterChip,
  FilterChipKey,
  FilterChipLabel,
  FilterChipRemove,
} from "#/components/filter-chip.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  Combobox,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { NO_FILTERS, TYPE_VALUES, type TransactionFilters } from "#/lib/transaction-filters.ts";
import { fold } from "#/lib/transaction-query.ts";
import { m } from "#/shared/i18n/messages.js";

import { accountLabel, categoryLabel, typeLabel } from "../-lib/filter-labels.ts";

// The search and the filters in one field, as GitLab's filtered search (DESIGN.md, Transaction
// search): the filters that are on sit inside it as tokens, "Category | Food ×", and the text after
// them is the free search (`q`). A period other than all time is a token too, set in the Filters
// panel. The field keeps no filter of its own: each token is a search param,
// so a link, the Filters panel and the field always agree.
//
// Focus lists the fields that fit the word being typed; picking one starts its token and lists its
// values; picking a value ends the token. Backspace in an empty field reopens the last token on its
// field, as GitLab does to edit it, and once more drops that field. `/` focuses the field; Esc
// closes the list, then drops a started token, then clears the text, then leaves the field.

type ValueField = "types" | "accounts" | "categories" | "payees";
type FlagField = "uncategorised" | "refunds" | "receipts";
const FLAG_FIELDS: readonly FlagField[] = ["uncategorised", "refunds", "receipts"];
const isFlag = (field: ValueField | FlagField): field is FlagField =>
  (FLAG_FIELDS as readonly string[]).includes(field);

interface Token {
  key: string;
  /** The field's name, before the value; none for a switch, whose label says it all. */
  field?: string | undefined;
  label: string;
  remove: () => void;
  /** The field to reopen when Backspace edits this token. */
  reopen?: ValueField | undefined;
}

type Item =
  | { kind: "field"; field: ValueField | FlagField; label: string; icon: Icon }
  | { kind: "value"; value: string; label: string };

const FIELDS: { field: ValueField | FlagField; label: () => string; icon: Icon }[] = [
  { field: "types", label: m.search_key_type, icon: ArrowsDownUpIcon },
  { field: "accounts", label: m.search_key_account, icon: WalletIcon },
  { field: "categories", label: m.search_key_category, icon: TagIcon },
  { field: "payees", label: m.search_key_payee, icon: StorefrontIcon },
  { field: "uncategorised", label: m.tx_filter_uncategorised, icon: TrayIcon },
  { field: "refunds", label: m.tx_filter_refunds, icon: ArrowUUpLeftIcon },
  { field: "receipts", label: m.tx_filter_receipts, icon: ReceiptIcon },
];

const fieldName = (field: ValueField) => FIELDS.find((f) => f.field === field)?.label() ?? "";

/** A value list stays short; typing narrows it. */
const MAX_VALUES = 50;

export function FilteredSearch({
  ledger,
  filters,
  account,
  period,
  query,
  onFiltersChange,
  onAccountClear,
  onQueryChange,
  className,
}: {
  ledger: Ledger;
  filters: TransactionFilters;
  /** The account the list is narrowed to from the accounts panel (`account`), if any. */
  account: string | undefined;
  /** The period the list is cut to, named, unless it is all time: a token that clears it. */
  period: { label: string; clear: () => void } | undefined;
  query: string;
  /** Writes the filters given, leaving the others as they are. */
  onFiltersChange: (change: TransactionFilters) => void;
  onAccountClear: () => void;
  onQueryChange: (query: string) => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const caps = useShortcutCaps();
  const searchCaps = caps(shortcuts.search);
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  const [open, setOpen] = useState(false);
  // the field a token was started for, and the text that searches its values
  const [pending, setPending] = useState<ValueField | null>(null);
  const [valueText, setValueText] = useState("");

  const without = <T,>(values: readonly T[] | undefined, value: T) => {
    const rest = (values ?? []).filter((other) => other !== value);
    return rest.length ? rest : undefined;
  };
  const valueTokens = <T extends string>(
    field: ValueField,
    values: readonly T[] | undefined,
    labelOf: (value: T) => string,
  ): Token[] =>
    (values ?? []).map((value) => ({
      key: `${field}:${value}`,
      field: fieldName(field),
      label: labelOf(value),
      remove: () => onFiltersChange({ [field]: without(values, value) }),
      reopen: field,
    }));
  const tokens: Token[] = [
    ...(account
      ? [
          {
            key: "account",
            field: m.search_key_account(),
            label: accountLabel(account, ledger),
            remove: onAccountClear,
          },
        ]
      : []),
    ...(period
      ? [{ key: "period", field: m.search_key_period(), label: period.label, remove: period.clear }]
      : []),
    ...valueTokens("types", filters.types, typeLabel),
    ...valueTokens("accounts", filters.accounts, (id) => accountLabel(id, ledger)),
    ...valueTokens("categories", filters.categories, (id) => categoryLabel(id, ledger)),
    ...valueTokens("payees", filters.payees, (name) => name),
    ...FLAG_FIELDS.filter((field) => filters[field]).map((field) => ({
      key: field,
      label: FIELDS.find((f) => f.field === field)?.label() ?? "",
      remove: () => onFiltersChange({ [field]: undefined }),
    })),
  ];

  // The word the caret ends, which the fields are matched against and which picking one takes.
  const lastWord = /(\S*)$/.exec(query)?.[1] ?? "";
  const items: Item[] =
    pending === null
      ? FIELDS.filter(
          ({ field, label }) =>
            !(isFlag(field) && filters[field]) && fold(label()).includes(fold(lastWord)),
        ).map(({ field, label, icon }) => ({ kind: "field", field, label: label(), icon }))
      : valuesOf(pending, ledger, filters, valueText);

  const pickField = (field: ValueField | FlagField) => {
    onQueryChange(query.slice(0, query.length - lastWord.length).trimEnd());
    if (isFlag(field)) onFiltersChange({ [field]: true });
    else {
      setPending(field);
      setValueText("");
    }
  };
  const pickValue = (value: string) => {
    if (pending === null) return;
    const current: readonly string[] = filters[pending] ?? [];
    if (!current.includes(value)) onFiltersChange({ [pending]: [...current, value] });
    setPending(null);
    setValueText("");
  };
  const clearAll = () => {
    onFiltersChange(NO_FILTERS);
    if (account) onAccountClear();
    period?.clear();
    onQueryChange("");
    setPending(null);
    setValueText("");
    inputRef.current?.focus();
  };

  const text = pending === null ? query : valueText;

  // While the field is in use, its end (the text being typed) stays in view as tokens come and go
  // in a field too narrow for them all, as on a phone.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller && document.activeElement === inputRef.current) {
      scroller.scrollLeft = scroller.scrollWidth;
    }
  }, [tokens.length, pending, text]);
  const empty = tokens.length === 0 && query === "" && pending === null;

  return (
    <search className={className}>
      <Combobox
        items={items}
        filter={null}
        value={null}
        onValueChange={(item: Item | null) => {
          if (item === null) return;
          if (item.kind === "field") pickField(item.field);
          else pickValue(item.value);
        }}
        itemToStringLabel={(item: Item) => item.label}
        // the text is ours: Base UI would otherwise write a picked item's name into it
        inputValue={text}
        onInputValueChange={(next, details) => {
          if (details.reason !== "input-change") return;
          if (pending === null) onQueryChange(next);
          else setValueText(next);
        }}
        open={open && items.length > 0}
        onOpenChange={(next, details) => {
          // a pick goes on to the next step (a field's values, or the next field), as GitLab's does
          if (!next && details.reason === "item-press") return;
          setOpen(next);
        }}
        openOnInputClick
        autoHighlight
      >
        <InputGroup ref={anchorRef} className="w-full">
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
          {/* the tokens scroll sideways with the text, so the field keeps one line */}
          <div
            ref={scrollerRef}
            className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {tokens.map((token) => (
              <FilterChip key={token.key} size="sm" className="max-w-none shrink-0">
                {token.field && <FilterChipKey>{token.field}</FilterChipKey>}
                <FilterChipLabel>{token.label}</FilterChipLabel>
                <FilterChipRemove
                  aria-label={m.tx_filter_remove({ filter: token.label })}
                  onClick={token.remove}
                />
              </FilterChip>
            ))}
            {pending !== null && (
              <FilterChip size="sm" className="shrink-0">
                <FilterChipKey>{fieldName(pending)}</FilterChipKey>
              </FilterChip>
            )}
            <ComboboxChipsInput
              ref={inputRef}
              render={<InputGroupInput />}
              className="h-full min-w-24 px-1.5"
              // not type="search": the browser would add its own clear button beside ours
              enterKeyHint="search"
              aria-label={pending === null ? m.tx_search_label() : fieldName(pending)}
              placeholder={empty ? m.tx_filtered_search_placeholder() : ""}
              autoComplete="off"
              spellCheck={false}
              onFocus={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Backspace" && text === "") {
                  event.preventDefault();
                  if (pending !== null) setPending(null);
                  else {
                    const last = tokens.at(-1);
                    if (!last) return;
                    last.remove();
                    if (last.reopen) setPending(last.reopen);
                  }
                  setOpen(true);
                }
                // Esc closes the list first (Base UI's); then a started token goes, the text,
                // and last the focus
                if (event.key === "Escape" && !(open && items.length > 0)) {
                  event.preventDefault();
                  if (pending !== null) setPending(null);
                  else if (query) onQueryChange("");
                  else event.currentTarget.blur();
                }
              }}
            />
          </div>
          {!empty ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                variant="ghost"
                size="icon-xs"
                aria-label={m.tx_filtered_search_clear()}
                onClick={clearAll}
              >
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          ) : (
            searchCaps && (
              <InputGroupAddon align="inline-end">
                <ShortcutKeys keys={searchCaps} />
              </InputGroupAddon>
            )
          )}
        </InputGroup>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxList>
            {(item: Item) =>
              item.kind === "field" ? (
                <ComboboxItem key={item.field} value={item}>
                  <item.icon />
                  {item.label}
                </ComboboxItem>
              ) : (
                <ComboboxItem key={item.value} value={item}>
                  {item.label}
                </ComboboxItem>
              )
            }
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </search>
  );
}

/**
 * A field's values that fit the text and are not picked yet, by their names. A payee is any text,
 * as a link may name one the ledger does not have, so the text itself follows the names when none
 * is it: Enter still takes the first name that fits.
 */
function valuesOf(
  field: ValueField,
  ledger: Ledger,
  filters: TransactionFilters,
  text: string,
): Item[] {
  const picked = new Set<string>(filters[field] ?? []);
  const all: { value: string; label: string }[] =
    field === "types"
      ? TYPE_VALUES.map((type) => ({ value: type, label: typeLabel(type) }))
      : field === "accounts"
        ? ledger.accounts.map((a) => ({ value: a.id, label: accountLabel(a.id, ledger) }))
        : field === "categories"
          ? ledger.tags.map((t) => ({ value: t.id, label: categoryLabel(t.id, ledger) }))
          : ledger.merchants.map((p) => ({ value: p.title, label: p.title }));
  const query = fold(text.trim());
  const fits = all
    .filter(({ value, label }) => !picked.has(value) && fold(label).includes(query))
    .slice(0, MAX_VALUES)
    .map((v) => ({ kind: "value" as const, ...v }));
  const typed = text.trim();
  if (field === "payees" && typed && !fits.some((v) => fold(v.label) === query)) {
    return [...fits, { kind: "value", value: typed, label: typed }];
  }
  return fits;
}
