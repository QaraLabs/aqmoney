import {
  ArrowUUpLeftIcon,
  ArrowsLeftRightIcon,
  CaretLeftIcon,
  CaretRightIcon,
  FunnelSimpleIcon,
  QuestionIcon,
  ReceiptIcon,
  ScalesIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WalletIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useFormatForAria, useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { useRef, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { AccountGlyph } from "#/components/account-glyph.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CheckboxMark } from "#/components/ui/checkbox.tsx";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "#/components/ui/command.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuEmpty,
  DropdownMenuFilter,
  DropdownMenuGroup,
  DropdownMenuInput,
  DropdownMenuList,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "#/lib/category.ts";
import { localeAtom } from "#/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { activeFilters, TYPE_VALUES, type TransactionFilters } from "#/lib/transaction-filters.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import { accountLabel, categoryLabel, typeLabel } from "../-lib/filter-labels.ts";
import {
  categoryTick,
  categoryTree,
  matchingRows,
  toggleCategory,
  toggleValue,
  type ValueRow,
} from "../-lib/filter-menu.ts";

// The filter menu (DESIGN.md, Filter menu): Filter, beside the search, lists the fields the list
// can be narrowed by. A field with values (Account, Category, Payee, Type) opens them beside the
// menu, each a row with a checkbox; ticking one applies at once and the menu stays open. The three
// switches are ticked in the menu itself. Both lists are typed into to narrow them. On a phone it
// is a sheet from the bottom, and a field's values take the sheet's place, with a way back. The
// period is not a filter here: it has the list's period control.
//
// It holds no filter of its own: each row reads its search param and writes it back, so the
// tokens in the search, a link and the menu always agree.

type ValueField = "types" | "accounts" | "categories" | "payees";
type FlagField = "uncategorised" | "refunds" | "receipts" | "inBalance";

const FIELDS: { field: ValueField; label: () => string; icon: Icon }[] = [
  { field: "accounts", label: m.search_key_account, icon: WalletIcon },
  { field: "categories", label: m.search_key_category, icon: SquaresFourIcon },
  { field: "payees", label: m.search_key_payee, icon: StorefrontIcon },
  { field: "types", label: m.search_key_type, icon: ArrowsLeftRightIcon },
];

const FLAGS: { field: FlagField; label: () => string; icon: Icon }[] = [
  { field: "inBalance", label: m.tx_filter_menu_in_balance, icon: ScalesIcon },
  { field: "uncategorised", label: m.tx_filter_menu_uncategorised, icon: QuestionIcon },
  { field: "refunds", label: m.tx_filter_menu_refunds, icon: ArrowUUpLeftIcon },
  { field: "receipts", label: m.tx_filter_menu_receipts, icon: ReceiptIcon },
];

/** A ledger has more payees than a list should hold; typing narrows them. */
const MAX_PAYEES = 50;

interface FilterMenuProps {
  ledger: Ledger;
  filters: TransactionFilters;
  /** Writes the filters given, leaving the others as they are. */
  onFiltersChange: (change: TransactionFilters) => void;
}

type FieldProps = FilterMenuProps;

export function FilterMenu(props: FilterMenuProps) {
  const { filters, onFiltersChange } = props;
  const phone = !useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const caps = useShortcutCaps();
  const formatForAria = useFormatForAria();
  useHotkey(shortcuts.filter, () => setOpen(true));

  const count = activeFilters(filters);
  const buttonProps = {
    variant: "outline",
    "aria-label": count > 0 ? m.tx_filter_count({ count }) : m.tx_filter(),
    "aria-keyshortcuts": formatForAria(shortcuts.filter),
    className: "shrink-0",
  } as const;
  const face = (
    <>
      {/* How many filters are on stands where the funnel was, so the button keeps its width and
          the search beside it never resizes. */}
      {count > 0 ? (
        <span
          data-icon="inline-start"
          aria-hidden
          className="grid size-4 place-items-center rounded-full bg-primary text-[0.625rem] font-semibold text-primary-foreground tabular-nums"
        >
          {count}
        </span>
      ) : (
        <FunnelSimpleIcon data-icon="inline-start" />
      )}
      {/* a phone keeps the row for the search: the funnel, or the count, says it */}
      <span className="max-sm:sr-only">{m.tx_filter()}</span>
      <ShortcutKeys keys={caps(shortcuts.filter)} />
    </>
  );

  if (phone)
    return (
      <>
        <Button
          {...buttonProps}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          {face}
        </Button>
        <FilterSheet {...props} open={open} onOpenChange={setOpen} />
      </>
    );

  return (
    <DropdownMenuFilter>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger render={<Button {...buttonProps} />}>{face}</DropdownMenuTrigger>
        <DropdownMenuContent className="w-66">
          <DropdownMenuInput aria-label={m.tx_filter_by()} placeholder={m.tx_filter_by()} />
          <DropdownMenuEmpty>{m.tx_filter_none_found()}</DropdownMenuEmpty>
          <DropdownMenuList>
            <DropdownMenuGroup>
              {FIELDS.map(({ field }) => (
                <ValuesSubmenu key={field} field={field} {...props} />
              ))}
            </DropdownMenuGroup>
            <DropdownMenuGroup>
              <DropdownMenuSeparator />
              {FLAGS.map(({ field, label, icon: FlagIcon }) => (
                <DropdownMenuCheckboxItem
                  key={field}
                  checked={filters[field] === true}
                  onCheckedChange={(on) => onFiltersChange({ [field]: on || undefined })}
                >
                  <FlagIcon />
                  {label()}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuList>
        </DropdownMenuContent>
      </DropdownMenu>
    </DropdownMenuFilter>
  );
}

/** How many values a field has applied, before its caret; nothing while it has none. */
function Applied({ count }: { count: number }) {
  if (count === 0) return null;
  return <span className="text-muted-foreground tabular-nums">{count}</span>;
}

/** The end of a field's row in the sheet: what it has applied, then the caret that opens it. */
function FieldEnd({ count }: { count: number }) {
  return (
    <>
      <span className="ml-auto flex">
        <Applied count={count} />
      </span>
      {/* the shortcut slot: it stands in for the row's own tick */}
      <CommandShortcut className="ml-0">
        <CaretRightIcon />
      </CommandShortcut>
    </>
  );
}

/** A field's values beside the menu: typed into to narrow them, each ticked on its own. */
function ValuesSubmenu({ field, ...props }: FieldProps & { field: ValueField }) {
  const locale = useSelector(localeAtom);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const { label, icon: FieldIcon } = fieldOf(field);
  const rows = matchingRows(valueRows(field, props, locale, showArchived), query, limitOf(field));
  return (
    // the rows are matched here: a subcategory stays under its category, and payees are capped
    <DropdownMenuFilter filter={null} value={query} onValueChange={setQuery}>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger label={label()}>
          <FieldIcon />
          <span className="flex-1">{label()}</span>
          <Applied count={props.filters[field]?.length ?? 0} />
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-66">
          <DropdownMenuInput aria-label={label()} placeholder={label()} />
          {rows.length === 0 && <DropdownMenuEmpty>{m.tx_filter_none_found()}</DropdownMenuEmpty>}
          {hasArchived(field, props.ledger) && (
            <DropdownMenuCheckboxItem checked={showArchived} onCheckedChange={setShowArchived}>
              {m.archived_show()}
            </DropdownMenuCheckboxItem>
          )}
          <DropdownMenuList>
            {rows.map((row) => (
              <DropdownMenuCheckboxItem
                key={row.value}
                variant="box"
                checked={row.tick === "on"}
                indeterminate={row.tick === "mixed"}
                onCheckedChange={() => props.onFiltersChange(toggled(field, row.value, props))}
              >
                <ValueContent field={field} row={row} ledger={props.ledger} />
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuList>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </DropdownMenuFilter>
  );
}

/**
 * The menu on a phone, a sheet from the bottom: the fields, then one field's values in their
 * place, with a way back.
 */
function FilterSheet({
  open,
  onOpenChange,
  ...props
}: FieldProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const locale = useSelector(localeAtom);
  const [field, setField] = useState<ValueField | null>(null);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const show = (next: ValueField | null) => {
    setField(next);
    setShowArchived(false);
    setQuery("");
  };
  const { filters, onFiltersChange } = props;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        // it opens on the fields again
        if (next) show(null);
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        // not the values' search: the keyboard would cover half of a list still unread
        initialFocus={list}
        className="max-h-[90dvh] rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="flex-row items-center gap-2 pb-2">
          {field !== null && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="-ml-2"
              aria-label={m.tx_filter_back()}
              onClick={() => show(null)}
            >
              <CaretLeftIcon />
            </Button>
          )}
          <SheetTitle>{field === null ? m.tx_filter() : fieldOf(field).label()}</SheetTitle>
        </SheetHeader>
        {field !== null && hasArchived(field, props.ledger) && (
          <div className="px-3">
            <ArchivedToggle open={showArchived} onChange={setShowArchived} />
          </div>
        )}
        {/* the rows are matched here, as the menu's are */}
        <Command shouldFilter={false} label={m.tx_filter()} className="min-h-0 px-3">
          {field !== null && (
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder={fieldOf(field).label()}
            />
          )}
          <CommandList ref={list} tabIndex={-1}>
            {field === null ? (
              <>
                <CommandGroup>
                  {FIELDS.map(({ field: name, label, icon: FieldIcon }) => (
                    <CommandItem key={name} value={name} onSelect={() => show(name)}>
                      <FieldIcon />
                      {label()}
                      <FieldEnd count={filters[name]?.length ?? 0} />
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
                <CommandGroup>
                  {FLAGS.map(({ field: name, label, icon: FlagIcon }) => (
                    <CommandItem
                      key={name}
                      value={name}
                      data-checked={filters[name] === true}
                      onSelect={() => onFiltersChange({ [name]: !filters[name] || undefined })}
                    >
                      <FlagIcon />
                      {label()}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            ) : (
              <>
                <CommandEmpty>{m.tx_filter_none_found()}</CommandEmpty>
                {matchingRows(
                  valueRows(field, props, locale, showArchived),
                  query,
                  limitOf(field),
                ).map((row) => (
                  <CommandItem
                    key={row.value}
                    value={row.value}
                    onSelect={() => onFiltersChange(toggled(field, row.value, props))}
                  >
                    <CheckboxMark state={row.tick} />
                    <ValueContent field={field} row={row} ledger={props.ledger} />
                  </CommandItem>
                ))}
              </>
            )}
          </CommandList>
        </Command>
      </SheetContent>
    </Sheet>
  );
}

const fieldOf = (field: ValueField) => FIELDS.find((f) => f.field === field) ?? FIELDS[0]!;

const hasArchived = (field: ValueField, ledger: Ledger) =>
  field === "accounts"
    ? [...ledger.accountsById.values()].some((a) => a.archive)
    : field === "categories" && ledger.tags.some((t) => t.archive);

const limitOf = (field: ValueField) => (field === "payees" ? MAX_PAYEES : Infinity);

/**
 * A field's rows, ticked as its search param says. A value the ledger no longer has (a deleted
 * account, a link's payee) leads the list, so it can be unticked here.
 */
function valueRows(
  field: ValueField,
  { ledger, filters }: Pick<FieldProps, "ledger" | "filters">,
  locale: string,
  showArchived: boolean,
): ValueRow[] {
  const flat = <T extends string>(
    picked: readonly T[] | undefined,
    options: readonly T[],
    labelOf: (value: T) => string,
  ): ValueRow[] =>
    [...new Set([...(picked ?? []).filter((v) => !options.includes(v)), ...options])].map(
      (value) => ({
        value,
        label: labelOf(value),
        tick: picked?.includes(value) ? "on" : "off",
      }),
    );
  switch (field) {
    case "types":
      return flat(filters.types, TYPE_VALUES, typeLabel);
    case "accounts":
      return flat(
        filters.accounts,
        (showArchived ? [...ledger.accountsById.values()] : ledger.accounts).map((a) => a.id),
        (id) => accountLabel(id, ledger),
      );
    case "payees":
      return flat(
        filters.payees,
        ledger.merchants.map((p) => p.title),
        (name) => name,
      );
    case "categories": {
      const picked = filters.categories ?? [];
      const gone = picked.filter((id) => !ledger.tagsById.has(id));
      const offered = ledger.tags.filter(
        (tag) => showArchived || !tag.archive || picked.includes(tag.id),
      );
      const ids = new Set(offered.map((tag) => tag.id));
      return [
        ...gone.map((id) => ({ value: id, label: categoryLabel(id, ledger), tick: "on" as const })),
        ...categoryTree(offered, locale).map((tag) => ({
          value: tag.id,
          label: tag.title,
          tick: categoryTick(tag, picked, ledger.tags),
          parent: tag.parent !== null && ids.has(tag.parent) ? tag.parent : undefined,
        })),
      ];
    }
  }
}

/** The filters after a press on one of a field's rows. */
function toggled(
  field: ValueField,
  value: string,
  { ledger, filters }: Pick<FieldProps, "ledger" | "filters">,
): TransactionFilters {
  switch (field) {
    case "types": {
      const type = TYPE_VALUES.find((t) => t === value);
      return type ? { types: toggleValue(filters.types, type) } : {};
    }
    case "accounts":
      return { accounts: toggleValue(filters.accounts, value) };
    case "payees":
      return { payees: toggleValue(filters.payees, value) };
    case "categories": {
      const tag = ledger.tagsById.get(value);
      return {
        categories: tag
          ? toggleCategory(tag, filters.categories, ledger.tags)
          : toggleValue(filters.categories, value),
      };
    }
  }
}

/**
 * A value's row after its checkbox: its mark and its name. The checkboxes keep one column; a
 * subcategory's mark starts under its category's name.
 */
function ValueContent({
  field,
  row,
  ledger,
}: {
  field: ValueField;
  row: ValueRow;
  ledger: Ledger;
}) {
  const archived =
    field === "accounts"
      ? ledger.accountsById.get(row.value)?.archive
      : field === "categories" && ledger.tagsById.get(row.value)?.archive;
  return (
    <>
      {row.parent !== undefined && <span className="w-4.5 shrink-0" />}
      <ValueGlyph field={field} value={row.value} ledger={ledger} />
      <span className="truncate">
        {row.label}
        {archived && <span className="text-faint"> · {m.accounts_archived()}</span>}
      </span>
    </>
  );
}

/** What marks a value in its row: an account's logo or glyph, a category's icon in its colour. */
function ValueGlyph({
  field,
  value,
  ledger,
}: {
  field: ValueField;
  value: string;
  ledger: Ledger;
}) {
  if (field === "accounts") {
    const account = ledger.accountsById.get(value);
    return (
      <AccountGlyph
        // an account that is gone shows the plain wallet glyph
        type={account?.type ?? ""}
        company={account?.company ?? null}
        savings={account ? accountGroup(account) === "savings" : false}
      />
    );
  }
  if (field === "categories") {
    const tag = ledger.tagsById.get(value);
    if (!tag) return null;
    // the runtime value: the category's colour
    const paint: React.CSSProperties & { "--chip": string } = {
      "--chip": categoryColor(tag, ledger.tagsById),
    };
    return (
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center text-(--chip) [&_[data-slot=icon-chip-mask]]:size-4.5 [&_svg]:size-4.5"
        style={paint}
      >
        <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
      </span>
    );
  }
  return null;
}
