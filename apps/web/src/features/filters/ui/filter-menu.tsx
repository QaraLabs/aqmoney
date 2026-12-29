import { IoChevronBack, IoChevronForward, IoFunnel } from "react-icons/io5";
import { useAppHotkeys, useFormatForAria, useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { Fragment, useRef, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CheckboxMark } from "#/components/ui/checkbox.tsx";
import {
  Command,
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
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuList,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "#/lib/category.ts";
import { localeAtom } from "#/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { fold } from "#/lib/transaction-query.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { m } from "#/shared/i18n/messages.js";

import { fieldInfo } from "../lib/fields.ts";
import { matchingRows } from "../lib/filter-values.ts";
import type { ValueRow } from "../lib/filter-values.ts";
import { EXCLUDE_KEYS, FLAG_FIELDS, isExcludable, VALUE_FIELDS } from "../lib/use-filters.ts";
import type { Filters, ValueField } from "../lib/use-filters.ts";
import { hasArchived, pressed, valueRows } from "../lib/value-rows.ts";

// The filter menu (DESIGN.md, Filter menu), the same on every screen that can be narrowed: Filter,
// one control tall beside the period, opens the fields the screen offers, anchored under the
// button. A field opens its values alongside the menu on desktop and in place on a phone; ticking one applies at once and
// the menu stays open, so there is no Done and no Apply. Typing over the fields finds values of any
// of them ("Cash") without opening one. An account or a category can be left out instead of kept.
// On a phone the same menu is a sheet from the bottom.
//
// It holds no filter of its own: each row reads its search param and writes it back (`useFilters`),
// so the chips, the accounts panel, a link and the menu always agree.

/** A ledger has more payees than a list should hold; typing narrows them. */
const MAX_PAYEES = 50;
/** Values of one field found from the list of fields. */
const MAX_FOUND = 6;

const INCLUSION = ["include", "exclude"] as const;

interface MenuProps {
  filters: Filters;
  ledger: Ledger;
}

export function FilterMenu({ filters, ledger }: MenuProps) {
  const { count, panel } = filters;
  const phone = !useMediaQuery("(min-width: 640px)");
  const caps = useShortcutCaps();
  const formatForAria = useFormatForAria();
  const filterKey = useAppHotkeys().filter.hotkey;
  const trigger = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const open = panel !== null;
  const setOpen = (next: boolean) => (next ? filters.open() : filters.close());
  useHotkey(shortcuts.filter, () => filters.open());

  const buttonProps = {
    ref: trigger,
    variant: "quiet",
    size: "icon",
    "aria-label": count > 0 ? m.tx_filter_count({ count }) : m.tx_filter(),
    "aria-keyshortcuts": filterKey ? formatForAria(filterKey) : undefined,
    "data-filter-trigger": "",
    className: "shrink-0",
  } as const;
  // How many filters are on stands where the funnel was.
  const face =
    count > 0 ? (
      <span
        aria-hidden
        className="grid size-5 place-items-center rounded-full bg-primary text-xs leading-none text-primary-foreground tabular-nums"
      >
        {count}
      </span>
    ) : (
      <IoFunnel />
    );
  const [query, setQuery] = useState("");
  if (phone) {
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
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            // not the search: the keyboard would cover half of a list still unread
            initialFocus={body}
            finalFocus={trigger}
            className="max-h-[90dvh] rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="pb-0">
              <SheetTitle>{m.tx_filter()}</SheetTitle>
            </SheetHeader>
            <div ref={body} tabIndex={-1} className="flex min-h-0 flex-col outline-none">
              {panel && (
                <FilterPanel
                  key={panel.field ?? ""}
                  filters={filters}
                  ledger={ledger}
                  field={panel.field}
                  exclude={panel.exclude}
                />
              )}
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <DropdownMenuFilter filter={null} value={query} onValueChange={setQuery}>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setQuery("");
          }
          setOpen(next);
        }}
      >
        <Tooltip>
          <TooltipTrigger render={<DropdownMenuTrigger render={<Button {...buttonProps} />} />}>
            {face}
          </TooltipTrigger>
          <TooltipContent>
            {m.tx_filter()}
            <ShortcutKeys keys={caps(shortcuts.filter)} />
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start" finalFocus={trigger} className="w-66">
          <DropdownMenuInput aria-label={m.tx_filter_by()} placeholder={m.tx_filter_by()} />
          {open && <DesktopFields filters={filters} ledger={ledger} query={query} />}
        </DropdownMenuContent>
      </DropdownMenu>
    </DropdownMenuFilter>
  );
}

function DesktopFields({ filters, ledger, query }: MenuProps & { query: string }) {
  const locale = useSelector(localeAtom);
  const { values, fields, change } = filters;
  const { valueFields, flags, found } = matchingFields(fields, query, (field) =>
    matchingRows(
      valueRows(field, { ledger, filters: values, exclude: false }, locale, false),
      query,
      MAX_FOUND,
    ),
  );
  return (
    <>
      {!valueFields.length && !flags.length && !found.length && (
        <DropdownMenuEmpty>{m.tx_filter_none_found()}</DropdownMenuEmpty>
      )}
      <DropdownMenuList>
        {valueFields.map((field) => (
          <ValuesSubmenu key={field} filters={filters} ledger={ledger} field={field} />
        ))}
        {!!flags.length && !!valueFields.length && <DropdownMenuSeparator />}
        {flags.map((flag) => {
          const { label, icon: Icon } = fieldInfo[flag];
          return (
            <DropdownMenuCheckboxItem
              key={flag}
              checked={values[flag] === true}
              onCheckedChange={(checked) => change({ [flag]: checked || undefined })}
            >
              <Icon />
              {label()}
            </DropdownMenuCheckboxItem>
          );
        })}
        {found.map(({ field, rows }) => (
          <DropdownMenuGroup key={field}>
            <DropdownMenuLabel>{fieldInfo[field].label()}</DropdownMenuLabel>
            <DesktopValues
              field={field}
              filters={filters}
              ledger={ledger}
              rows={rows}
              exclude={false}
            />
          </DropdownMenuGroup>
        ))}
      </DropdownMenuList>
      {filters.count > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={filters.clear}>{m.tx_filters_reset()}</DropdownMenuItem>
        </>
      )}
    </>
  );
}

function DesktopValues({
  field,
  filters,
  ledger,
  rows,
  exclude,
}: MenuProps & { field: ValueField; rows: ReadonlyArray<ValueRow>; exclude: boolean }) {
  return rows.map((row) => (
    <DropdownMenuCheckboxItem
      key={row.value}
      variant="box"
      checked={row.tick === "on"}
      indeterminate={row.tick === "mixed"}
      onCheckedChange={() =>
        filters.change(pressed(field, row.value, { ledger, filters: filters.values, exclude }))
      }
    >
      <ValueContent field={field} row={row} ledger={ledger} />
    </DropdownMenuCheckboxItem>
  ));
}

function ValuesSubmenu({ field, filters, ledger }: MenuProps & { field: ValueField }) {
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const { label, icon: Icon } = fieldInfo[field];
  const open = filters.panel?.field === field;
  const exclude = open && filters.panel?.exclude === true;
  const on = fieldCount(filters.values, field);
  return (
    <DropdownMenuFilter filter={null} value={query} onValueChange={setQuery}>
      <DropdownMenuSub
        open={open}
        onOpenChange={(next) => {
          if (next) {
            filters.open(field);
          } else {
            setQuery("");
            if (open) {
              filters.open();
            }
          }
        }}
      >
        <DropdownMenuSubTrigger label={label()}>
          <Icon />
          <span className="flex-1">{label()}</span>
          {on || null}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-66">
          <DropdownMenuInput aria-label={label()} placeholder={label()} />
          {isExcludable(field) && (
            <DropdownMenuCheckboxItem
              checked={exclude}
              onCheckedChange={(out) => filters.open(field, out)}
            >
              {m.filter_exclude()}
            </DropdownMenuCheckboxItem>
          )}
          {hasArchived(field, ledger) && (
            <DropdownMenuCheckboxItem checked={archived} onCheckedChange={setArchived}>
              {m.archived_show()}
            </DropdownMenuCheckboxItem>
          )}
          {open && (
            <SubmenuValues
              filters={filters}
              ledger={ledger}
              field={field}
              exclude={exclude}
              archived={archived}
              query={query}
            />
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </DropdownMenuFilter>
  );
}

function SubmenuValues({
  field,
  filters,
  ledger,
  exclude,
  archived,
  query,
}: MenuProps & { field: ValueField; exclude: boolean; archived: boolean; query: string }) {
  const locale = useSelector(localeAtom);
  const rows = matchingRows(
    valueRows(field, { ledger, filters: filters.values, exclude }, locale, archived),
    query,
    field === "payees" ? MAX_PAYEES : Infinity,
  );
  return (
    <>
      {!rows.length && (
        <p className="p-3 type-label text-muted-foreground">{m.tx_filter_none_found()}</p>
      )}
      <DropdownMenuList>
        <DesktopValues
          field={field}
          filters={filters}
          ledger={ledger}
          rows={rows}
          exclude={exclude}
        />
      </DropdownMenuList>
    </>
  );
}

/** The menu's body: the fields, or one field's values. */
function FilterPanel({
  filters,
  ledger,
  field,
  exclude,
}: MenuProps & { field: ValueField | null; exclude: boolean }) {
  const locale = useSelector(localeAtom);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const { values, change, count } = filters;
  const excludable = field !== null && isExcludable(field);
  const name = field === null ? m.tx_filter_by() : fieldInfo[field].label();
  const none = (
    <p role="status" className="py-6 text-center type-label font-normal text-muted-foreground">
      {m.tx_filter_none_found()}
    </p>
  );

  const rowsOf = (of: ValueField, archived: boolean, limit: number, out = false) =>
    matchingRows(
      valueRows(of, { ledger, filters: values, exclude: out }, locale, archived),
      query,
      limit,
    );
  const valueItem = (of: ValueField, row: ValueRow, out = false) => (
    <CommandItem
      key={row.value}
      value={`${of}:${row.value}`}
      aria-checked={row.tick === "mixed" ? "mixed" : row.tick === "on"}
      onSelect={() => change(pressed(of, row.value, { ledger, filters: values, exclude: out }))}
    >
      <CheckboxMark state={row.tick} />
      <ValueContent field={of} row={row} ledger={ledger} />
    </CommandItem>
  );

  return (
    <>
      {/* the rows are matched here: a subcategory stays under its category, and payees are capped */}
      <Command
        shouldFilter={false}
        label={name}
        className="min-h-0"
        onKeyDown={(event) => {
          // an empty search steps back to the fields, as a command menu's pages do
          if (event.key !== "Backspace" || field === null || query !== "") {
            return;
          }
          event.preventDefault();
          filters.open();
        }}
      >
        {field !== null && (
          <div className="flex items-center gap-2 px-1.5 pt-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={m.tx_filter_back()}
              onClick={() => filters.open()}
            >
              <IoChevronBack />
            </Button>
            <span className="type-label text-foreground">{name}</span>
            {hasArchived(field, ledger) && (
              <span className="ml-auto flex">
                <ArchivedToggle open={showArchived} onChange={setShowArchived} />
              </span>
            )}
          </div>
        )}
        {/* a phone's keyboard would cover the list, so there the reader opens it */}
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={field === null ? name : m.filter_find()}
        />
        {excludable && (
          <div className="px-1.5 pb-1">
            <SegmentedControl
              aria-label={m.filter_inclusion()}
              size="sm"
              values={INCLUSION}
              value={exclude ? "exclude" : "include"}
              onValueChange={(next) => filters.open(field, next === "exclude")}
              className="w-full *:flex-1"
            >
              <ToggleGroupItem value="include">{m.filter_include()}</ToggleGroupItem>
              <ToggleGroupItem value="exclude">{m.filter_exclude()}</ToggleGroupItem>
            </SegmentedControl>
          </div>
        )}
        <CommandList
          label={name}
          className="max-sm:max-h-[60dvh]"
          // a press on a row leaves the focus in the search, so the keyboard goes on from it
          onMouseDown={(event) => event.preventDefault()}
        >
          {field === null ? (
            <FieldList
              filters={filters}
              query={query}
              none={none}
              rowsOf={(of) => rowsOf(of, false, MAX_FOUND)}
              valueItem={(of, row) => valueItem(of, row)}
            />
          ) : (
            <FieldValues
              rows={rowsOf(
                field,
                showArchived,
                field === "payees" ? MAX_PAYEES : Infinity,
                excludable && exclude,
              )}
              none={none}
              valueItem={(row) => valueItem(field, row, excludable && exclude)}
            />
          )}
        </CommandList>
      </Command>
      {count > 0 && (
        <div className="flex border-t border-border p-1.5">
          <Button variant="ghost" size="sm" onClick={filters.clear}>
            {m.tx_filters_reset()}
          </Button>
        </div>
      )}
    </>
  );
}

function FieldValues({
  rows,
  none,
  valueItem,
}: {
  rows: ReadonlyArray<ValueRow>;
  none: React.ReactNode;
  valueItem: (row: ValueRow) => React.ReactNode;
}) {
  return rows.length === 0 ? none : <CommandGroup>{rows.map(valueItem)}</CommandGroup>;
}

function fieldCount(values: Filters["values"], field: ValueField) {
  return (
    (values[field]?.length ?? 0) +
    (isExcludable(field) ? (values[EXCLUDE_KEYS[field]]?.length ?? 0) : 0)
  );
}

function matchingFields(
  fields: Filters["fields"],
  query: string,
  rowsOf: (field: ValueField) => ReadonlyArray<ValueRow>,
) {
  const text = fold(query.trim());
  const named = <F extends (typeof fields)[number]>(all: ReadonlyArray<F>) =>
    all.filter((f) => fields.includes(f) && fold(fieldInfo[f].label()).includes(text));
  const valueFields = named(VALUE_FIELDS);
  const flags = named(FLAG_FIELDS);
  const found = text
    ? VALUE_FIELDS.filter((f) => fields.includes(f))
        .map((f) => ({ field: f, rows: rowsOf(f) }))
        .filter(({ rows }) => rows.length > 0)
    : [];
  return { valueFields, flags, found };
}

/** The fields and the switches; with text, those it names and the values it finds in any field. */
function FieldList({
  filters,
  query,
  none,
  rowsOf,
  valueItem,
}: {
  filters: Filters;
  query: string;
  none: React.ReactNode;
  rowsOf: (field: ValueField) => ReadonlyArray<ValueRow>;
  valueItem: (field: ValueField, row: ValueRow) => React.ReactNode;
}) {
  const { fields, values, change } = filters;
  const { valueFields, flags, found } = matchingFields(fields, query, rowsOf);
  if (valueFields.length + flags.length + found.length === 0) {
    return none;
  }
  return (
    <>
      {valueFields.length > 0 && (
        <CommandGroup>
          {valueFields.map((field) => {
            const { label, icon: FieldIcon } = fieldInfo[field];
            const on = fieldCount(values, field);
            return (
              <CommandItem key={field} value={field} onSelect={() => filters.open(field)}>
                <FieldIcon />
                {label()}
                <span className="ml-auto text-muted-foreground tabular-nums">{on || null}</span>
                {/* the shortcut slot: it stands in for the row's own tick */}
                <CommandShortcut className="ml-0">
                  <IoChevronForward />
                </CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>
      )}
      {flags.length > 0 && (
        <Fragment>
          {valueFields.length > 0 && <CommandSeparator />}
          <CommandGroup>
            {flags.map((flag) => {
              const { label, icon: FlagIcon } = fieldInfo[flag];
              return (
                <CommandItem
                  key={flag}
                  value={flag}
                  aria-checked={values[flag] === true}
                  data-checked={values[flag] === true}
                  onSelect={() => change({ [flag]: !values[flag] || undefined })}
                >
                  <FlagIcon />
                  {label()}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </Fragment>
      )}
      {found.map(({ field, rows }) => (
        <CommandGroup key={field} heading={fieldInfo[field].label()}>
          {rows.map((row) => valueItem(field, row))}
        </CommandGroup>
      ))}
    </>
  );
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
        account={account}
        savings={account ? accountGroup(account) === "savings" : false}
      />
    );
  }
  if (field === "categories") {
    const tag = ledger.tagsById.get(value);
    if (!tag) {
      return null;
    }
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
