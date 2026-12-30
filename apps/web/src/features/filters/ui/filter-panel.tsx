import { isExcludable } from "@aqmoney/core/filters/filter-fields.ts";
import type { FlagField, ValueField } from "@aqmoney/core/filters/filter-fields.ts";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { CheckboxMark } from "#/components/ui/checkbox.tsx";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "#/components/ui/command.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { fieldInfo } from "../lib/fields.ts";
import { matchingRows } from "@aqmoney/core/filters/filter-values.ts";
import type { ValueRow } from "@aqmoney/core/filters/filter-values.ts";
import type { Filters } from "../lib/use-filters.ts";
import { hasArchived, pressed, valueRows } from "@aqmoney/core/filters/value-rows.ts";

// What a pill of the filter bar opens. Ticking a row applies at once and the menu stays open, so
// there is no Done and no Apply.

/** A ledger has more payees than a list should hold; typing narrows them. */
const MAX_PAYEES = 50;

const INCLUSION = ["include", "exclude"] as const;

/** One field's values. An account or a category can be left out instead of kept. */
export function ValuesPanel({
  field,
  exclude,
  filters,
  ledger,
}: {
  field: ValueField;
  exclude: boolean;
  filters: Filters;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const { values, change } = filters;
  const name = fieldInfo[field].label();
  const rows = matchingRows(
    valueRows(field, { ledger, filters: values, exclude }, locale, archived),
    query,
    field === "payees" ? MAX_PAYEES : Infinity,
  );
  return (
    <>
      {/* the rows are matched here: a subcategory stays under its category, and payees are capped */}
      <Command shouldFilter={false} label={name} className="min-h-0 outline-none">
        {/* four types need no search */}
        {field !== "types" && (
          <CommandInput value={query} onValueChange={setQuery} placeholder={m.filter_find()} />
        )}
        {isExcludable(field) && (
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
        <TickList label={name}>
          {rows.length === 0 ? (
            <p
              role="status"
              className="py-6 text-center type-label font-normal text-muted-foreground"
            >
              {m.tx_filter_none_found()}
            </p>
          ) : (
            <CommandGroup>
              {rows.map((row) => (
                <CommandItem
                  key={row.value}
                  value={row.value}
                  aria-checked={row.tick === "mixed" ? "mixed" : row.tick === "on"}
                  onSelect={() =>
                    change(pressed(field, row.value, { ledger, filters: values, exclude }))
                  }
                >
                  <CheckboxMark state={row.tick} />
                  <ValueContent field={field} row={row} ledger={ledger} />
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </TickList>
      </Command>
      {hasArchived(field, ledger) && (
        <div className="flex border-t border-border p-1.5">
          <ArchivedToggle open={archived} onChange={setArchived} />
        </div>
      )}
    </>
  );
}

/** The switches: each is on or off, with no values of its own. */
export function FlagsPanel({
  filters: { values, change },
  flags,
}: {
  filters: Filters;
  flags: ReadonlyArray<FlagField>;
}) {
  return (
    <Command shouldFilter={false} label={m.filter_more()} className="min-h-0 outline-none">
      <TickList label={m.filter_more()}>
        <CommandGroup>
          {flags.map((flag) => {
            const { label, icon: Icon } = fieldInfo[flag];
            const on = values[flag] === true;
            return (
              <CommandItem
                key={flag}
                value={flag}
                aria-checked={on}
                onSelect={() => change({ [flag]: !on || undefined })}
              >
                <CheckboxMark state={on ? "on" : "off"} />
                <Icon />
                {label()}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </TickList>
    </Command>
  );
}

function TickList({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <CommandList
      label={label}
      className="max-sm:max-h-[60dvh]"
      // a press on a row leaves the focus where it was, so the keyboard goes on from it
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </CommandList>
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
export function ValueGlyph({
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
