import { useAppHotkeys, useFormatForAria, useHotkey } from "@tanstack/react-hotkeys";
import { useMemo, useRef } from "react";

import {
  FilterPill,
  FilterPillLabel,
  FilterPillRemove,
  FilterPillTrigger,
} from "#/components/filter-pill.tsx";
import { MerchantLogo } from "#/components/merchant-glyph.tsx";
import { ScrollRow } from "#/components/scroll-row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { payeeWebsites } from "@aqmoney/core/lib/merchant-usage.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { fieldInfo, flagLabels } from "../lib/fields.ts";
import { pickedValues } from "@aqmoney/core/filters/filter-labels.ts";
import type { PickedValue } from "@aqmoney/core/filters/filter-labels.ts";
import {
  EXCLUDE_KEYS,
  FLAG_FIELDS,
  isExcludable,
  VALUE_FIELDS,
} from "@aqmoney/core/filters/filter-fields.ts";
import type { FilterField, FlagField, ValueField } from "@aqmoney/core/filters/filter-fields.ts";
import type { Filters } from "../lib/use-filters.ts";
import { FlagsPanel, ValueGlyph, ValuesPanel } from "./filter-panel.tsx";

// The filters of a screen (DESIGN.md, Filter bar): a pill for each field it can be narrowed by, always
// in the same place under the header, so what can be filtered is seen without opening anything. A
// pill opens its own values under it (on a phone, in a sheet from the bottom) and, once some are
// ticked, says them in place of the field's name. Switches (Refunds, Has a receipt) share More; a
// screen with only one has it as a pill.
//
// It holds no filter of its own: each pill reads its search param and writes it back
// (`useFilters`), so the bar, the accounts panel and a link always agree.

/** How many of a field's values its pill names; with more, the first and a count. */
const NAMED = 2;

interface BarProps {
  filters: Filters;
  ledger: Ledger;
}

const valueFieldsOf = (fields: Filters["fields"]) => VALUE_FIELDS.filter((f) => fields.includes(f));
const flagsOf = (fields: Filters["fields"]) => FLAG_FIELDS.filter((f) => fields.includes(f));

export function FilterBar({
  filters,
  ledger,
  children,
}: BarProps & {
  /** What stands first in the row: Breakdown's Expenses or Income. */
  children?: React.ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const valueFields = valueFieldsOf(filters.fields);
  const flags = flagsOf(filters.fields);
  const [first] = valueFields;
  const filterKey = useAppHotkeys().filter.hotkey;
  const formatForAria = useFormatForAria();
  useHotkey(shortcuts.filter, () => first && filters.open(first));

  // × goes with the filter it takes off: the focus moves to `next`, the pill that stays
  const remove = (off: Filters["values"], next: FilterField | "more") => {
    filters.change(off);
    bar.current
      ?.querySelector<HTMLButtonElement>(`[data-field=${next}] [data-slot=filter-pill-trigger]`)
      ?.focus();
  };

  return (
    <div ref={bar} className="min-w-0 grow basis-full">
      <ScrollRow role="group" aria-label={m.filter_bar()}>
        {children}
        {valueFields.map((field) => (
          <ValuePill
            key={field}
            field={field}
            filters={filters}
            ledger={ledger}
            shortcut={field === first && filterKey ? formatForAria(filterKey) : undefined}
            onRemove={(off) => remove(off, field)}
          />
        ))}
        {flags.length > 1 && (
          <FilterPill data-field="more">
            <PillMenu
              title={m.filter_more()}
              open={filters.panel?.field === "more"}
              onOpenChange={(open) => (open ? filters.open("more") : filters.close("more"))}
              trigger={<FilterPillTrigger>{m.filter_more()}</FilterPillTrigger>}
            >
              <FlagsPanel filters={filters} flags={flags} />
            </PillMenu>
          </FilterPill>
        )}
        {/* after More, so ticking one does not move the menu it is ticked in */}
        {flags
          .filter((flag) => filters.values[flag] || flags.length === 1)
          .map((flag) => (
            <FlagPill
              key={flag}
              flag={flag}
              on={filters.values[flag] === true}
              onAdd={() => filters.change({ [flag]: true })}
              onRemove={() => remove({ [flag]: undefined }, flags.length > 1 ? "more" : flag)}
            />
          ))}
        {filters.count > 1 && (
          <Button variant="quiet" size="xs" onClick={filters.clear}>
            {m.filter_clear_all()}
          </Button>
        )}
      </ScrollRow>
    </div>
  );
}

/** The bar while the ledger loads: the same pills, not yet to be pressed, so nothing moves after. */
export function FilterBarLoading({
  fields,
  children,
}: {
  fields: Filters["fields"];
  children?: React.ReactNode;
}) {
  const flags = flagsOf(fields);
  const [only] = flags;
  return (
    <div inert className="min-w-0 grow basis-full">
      <ScrollRow>
        {children}
        {valueFieldsOf(fields).map((field) => (
          <FilterPill key={field}>
            <FilterPillTrigger>{fieldInfo[field].label()}</FilterPillTrigger>
          </FilterPill>
        ))}
        {only && (
          <FilterPill>
            <FilterPillTrigger menu={flags.length > 1}>
              {flags.length > 1 ? m.filter_more() : fieldInfo[only].label()}
            </FilterPillTrigger>
          </FilterPill>
        )}
      </ScrollRow>
    </div>
  );
}

/** The menu of a pill: under it, or on a phone in a sheet from the bottom. */
function PillMenu({
  title,
  open,
  onOpenChange,
  trigger,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  const phone = usePhone();
  const body = useRef<HTMLDivElement>(null);
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger render={trigger} />
        <SheetContent
          side="bottom"
          // not the search: the keyboard would cover half of a list still unread
          initialFocus={body}
          className="max-h-[90dvh] rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-0">
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <div ref={body} tabIndex={-1} className="flex min-h-0 flex-col outline-none">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align="start"
        aria-label={title}
        // the search, or the list itself where there is none, so the arrows work at once
        initialFocus={() =>
          body.current?.querySelector<HTMLElement>("input") ??
          body.current?.querySelector<HTMLElement>("[data-slot=command]") ??
          true
        }
        className="w-72 gap-0 p-0"
      >
        <div ref={body} className="flex min-h-0 flex-col">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ValuePill({
  field,
  filters,
  ledger,
  shortcut,
  onRemove,
}: BarProps & {
  field: ValueField;
  shortcut: string | undefined;
  onRemove: (off: Filters["values"]) => void;
}) {
  const { values, panel } = filters;
  const name = fieldInfo[field].label();
  const kept = pickedValues(field, values[field] ?? [], ledger);
  const param = isExcludable(field) ? EXCLUDE_KEYS[field] : undefined;
  const left = param ? pickedValues(field, values[param] ?? [], ledger) : [];
  const on = kept.length + left.length > 0;
  const say = (of: (picked: ReadonlyArray<PickedValue>) => string) =>
    [
      ...(kept.length > 0 ? [of(kept)] : []),
      ...(left.length > 0 ? [m.filter_except({ values: of(left) })] : []),
    ].join(" · ");
  const all = say((picked) => picked.map(({ label }) => label).join(", "));
  const short = say(summary);
  return (
    <FilterPill active={on} data-field={field}>
      <PillMenu
        title={name}
        open={panel?.field === field}
        // a field that only leaves values out opens on them
        onOpenChange={(open) =>
          open ? filters.open(field, kept.length === 0 && left.length > 0) : filters.close(field)
        }
        trigger={
          <FilterPillTrigger
            aria-keyshortcuts={shortcut}
            aria-label={on ? m.filter_edit({ filter: `${name}: ${all}` }) : undefined}
            title={on && short !== all ? all : undefined}
          >
            {on ? (
              <>
                <PillMark field={field} picked={kept.length > 0 ? kept : left} ledger={ledger} />
                <FilterPillLabel>{short}</FilterPillLabel>
              </>
            ) : (
              name
            )}
          </FilterPillTrigger>
        }
      >
        <ValuesPanel
          field={field}
          exclude={panel?.exclude === true}
          filters={filters}
          ledger={ledger}
        />
      </PillMenu>
      {on && (
        <FilterPillRemove
          aria-label={m.tx_filter_remove({ filter: `${name}: ${all}` })}
          onClick={() => onRemove({ [field]: undefined, ...(param && { [param]: undefined }) })}
        />
      )}
    </FilterPill>
  );
}

function summary(picked: ReadonlyArray<PickedValue>): string {
  const [first] = picked;
  return first && picked.length > NAMED
    ? `${first.label} +${picked.length - 1}`
    : picked.map(({ label }) => label).join(", ");
}

/** What marks the first value: a bank's logo, a category's icon, a payee's logo; else the field's icon. */
function PillMark({
  field,
  picked,
  ledger,
}: {
  field: ValueField;
  picked: ReadonlyArray<PickedValue>;
  ledger: Ledger;
}) {
  const Icon = fieldInfo[field].icon;
  const [first] = picked;
  if (first && field === "payees") {
    return <PayeeMark payee={first.id} ledger={ledger} />;
  }
  const known =
    first &&
    ((field === "accounts" && ledger.accountsById.has(first.id)) ||
      (field === "categories" && ledger.tagsById.has(first.id)));
  if (!known) {
    return <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  }
  return (
    <span
      aria-hidden
      className="flex size-5 shrink-0 items-center justify-center *:max-h-5 *:max-w-5 [&_img]:max-h-4.5 [&_img]:max-w-4.5 [&_svg]:max-h-4 [&_svg]:max-w-4"
    >
      <ValueGlyph field={field} value={first.id} ledger={ledger} />
    </span>
  );
}

function PayeeMark({ payee, ledger }: { payee: string; ledger: Ledger }) {
  const transactions = useTransactions().data;
  const { merchants, accountsById } = ledger;
  const domainOf = useMemo(
    () => payeeWebsites(merchants, transactions ?? [], accountsById),
    [merchants, transactions, accountsById],
  );
  const Icon = fieldInfo.payees.icon;
  return (
    <MerchantLogo domain={domainOf(payee)} className="size-4.5">
      <Icon className="size-4 text-muted-foreground" />
    </MerchantLogo>
  );
}

function FlagPill({
  flag,
  on,
  onAdd,
  onRemove,
}: {
  flag: FlagField;
  on: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const { label, icon: Icon } = fieldInfo[flag];
  return (
    <FilterPill active={on} data-field={flag}>
      <FilterPillTrigger menu={false} aria-pressed={on} onClick={on ? onRemove : onAdd}>
        {on && <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
        <FilterPillLabel>{on ? flagLabels[flag]() : label()}</FilterPillLabel>
      </FilterPillTrigger>
      {on && (
        <FilterPillRemove
          aria-label={m.tx_filter_remove({ filter: flagLabels[flag]() })}
          onClick={onRemove}
        />
      )}
    </FilterPill>
  );
}
