import { FunnelIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { DatePicker } from "#/components/date-picker.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "#/components/ui/combobox.tsx";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "#/components/ui/field.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { isPreset, rangeDays, type DateRange, type Period } from "#/lib/period.ts";
import { presetLabel } from "#/lib/period-label.ts";
import {
  activeFilters,
  NO_FILTERS,
  TYPE_VALUES,
  type TransactionFilters,
} from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";

import { accountLabel, categoryLabel, typeLabel } from "../-lib/filter-labels.ts";
import { TRANSACTIONS_DEFAULT_PERIOD, TRANSACTIONS_PRESETS } from "../-lib/view.ts";

// The filter panel (DESIGN.md, Filter panel): every filter of the list in one place. Filters beside
// the search opens it, a popover, or a sheet from the bottom on a phone. It holds no state of its
// own: each control reads its search param (the period's, or a filter's) and writes it back, so the
// chips beside the search, a link and the panel always agree.

const CUSTOM = "custom";

interface FilterPanelProps {
  ledger: Ledger;
  filters: TransactionFilters;
  /** Writes the filters given, leaving the others as they are. */
  onFiltersChange: (change: TransactionFilters) => void;
  period: Period;
  /** `period` resolved to dates. */
  range: DateRange;
  onPeriodChange: (period: Period) => void;
}

export function FilterPanel(props: FilterPanelProps) {
  const phone = !useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const count =
    activeFilters(props.filters) + (props.period === TRANSACTIONS_DEFAULT_PERIOD ? 0 : 1);
  const face = (
    <>
      <FunnelIcon data-icon="inline-start" />
      {/* a phone keeps the row for the search: the funnel and the count say it */}
      <span className="max-sm:sr-only">{m.tx_filters()}</span>
      {count > 0 && <Badge>{count}</Badge>}
    </>
  );
  const buttonProps = {
    variant: "outline",
    "aria-label": count > 0 ? m.tx_filters_count({ count }) : m.tx_filters(),
    className: "shrink-0",
  } as const;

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
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="pb-2">
              <SheetTitle>{m.tx_filters()}</SheetTitle>
            </SheetHeader>
            <div className="px-6">
              <FilterFields {...props} />
            </div>
          </SheetContent>
        </Sheet>
      </>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button {...buttonProps} />}>{face}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={m.tx_filters()}
        className="max-h-(--available-height) w-96 overflow-y-auto"
      >
        <FilterFields {...props} />
      </PopoverContent>
    </Popover>
  );
}

function FilterFields({
  ledger,
  filters,
  onFiltersChange,
  period,
  range,
  onPeriodChange,
}: FilterPanelProps) {
  const days = rangeDays(range);
  return (
    <FieldGroup className="gap-5">
      <FieldSet className="gap-2">
        <FieldLegend variant="label">{m.period_picker_label()}</FieldLegend>
        <ToggleGroup
          aria-label={m.period_presets()}
          variant="outline"
          size="sm"
          spacing={1}
          className="w-full flex-wrap"
          value={[isPreset(period) ? period : CUSTOM]}
          onValueChange={(next) => {
            const picked = TRANSACTIONS_PRESETS.find((p) => next.includes(p));
            if (picked !== undefined) onPeriodChange(picked);
            // Custom starts from the days shown, which the fields below then move
            else if (next.includes(CUSTOM)) onPeriodChange(days);
          }}
        >
          {TRANSACTIONS_PRESETS.map((preset) => (
            <ToggleGroupItem key={preset} value={preset}>
              {presetLabel(preset, isoDate(new Date()))}
            </ToggleGroupItem>
          ))}
          <ToggleGroupItem value={CUSTOM}>{m.period_custom()}</ToggleGroupItem>
        </ToggleGroup>
        {!isPreset(period) && (
          <div className="grid grid-cols-2 gap-2">
            <Field>
              <FieldLabel htmlFor="filter-from">{m.tx_filter_from()}</FieldLabel>
              <DatePicker
                id="filter-from"
                value={dateOf(period.first)}
                onValueChange={(date) => onPeriodChange({ ...period, first: isoDate(date) })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="filter-to">{m.tx_filter_to()}</FieldLabel>
              <DatePicker
                id="filter-to"
                value={dateOf(period.last)}
                onValueChange={(date) => onPeriodChange({ ...period, last: isoDate(date) })}
              />
            </Field>
          </div>
        )}
      </FieldSet>

      <FieldSet className="gap-2">
        <FieldLegend variant="label">{m.search_key_type()}</FieldLegend>
        <ToggleGroup
          aria-label={m.search_key_type()}
          multiple
          variant="outline"
          size="sm"
          spacing={1}
          className="w-full flex-wrap"
          value={[...(filters.types ?? [])]}
          onValueChange={(next) => {
            const types = TYPE_VALUES.filter((type) => next.includes(type));
            onFiltersChange({ types: types.length ? types : undefined });
          }}
        >
          {TYPE_VALUES.map((type) => (
            <ToggleGroupItem key={type} value={type}>
              {typeLabel(type)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>

      <ValuesField
        id="filter-account"
        label={m.search_key_account()}
        value={filters.accounts ?? []}
        options={ledger.accounts.map((a) => a.id)}
        labelOf={(id) => accountLabel(id, ledger)}
        onValueChange={(accounts) => onFiltersChange({ accounts })}
      />
      <ValuesField
        id="filter-category"
        label={m.search_key_category()}
        value={filters.categories ?? []}
        options={ledger.tags.map((t) => t.id)}
        labelOf={(id) => categoryLabel(id, ledger)}
        onValueChange={(categories) => onFiltersChange({ categories })}
      />
      <ValuesField
        id="filter-payee"
        label={m.search_key_payee()}
        value={filters.payees ?? []}
        options={ledger.merchants.map((p) => p.title)}
        labelOf={(name) => name}
        onValueChange={(payees) => onFiltersChange({ payees })}
      />

      {/* What a row lacks, is or carries, one switch each; "Show deleted" (#87) joins them */}
      <FieldGroup className="gap-3">
        <FlagField
          id="filter-uncategorised"
          label={m.tx_filter_uncategorised()}
          checked={filters.uncategorised === true}
          onCheckedChange={(on) => onFiltersChange({ uncategorised: on || undefined })}
        />
        <FlagField
          id="filter-refunds"
          label={m.tx_filter_refunds()}
          checked={filters.refunds === true}
          onCheckedChange={(on) => onFiltersChange({ refunds: on || undefined })}
        />
        <FlagField
          id="filter-receipts"
          label={m.tx_filter_receipts()}
          checked={filters.receipts === true}
          onCheckedChange={(on) => onFiltersChange({ receipts: on || undefined })}
        />
      </FieldGroup>

      <Button
        variant="secondary"
        disabled={activeFilters(filters) === 0 && period === TRANSACTIONS_DEFAULT_PERIOD}
        onClick={() => {
          onFiltersChange(NO_FILTERS);
          onPeriodChange(TRANSACTIONS_DEFAULT_PERIOD);
        }}
      >
        {m.tx_filters_reset()}
      </Button>
    </FieldGroup>
  );
}

function FlagField({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal" className="justify-between">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </Field>
  );
}

/**
 * Several values of one filter (accounts, categories, payees): chips in a field that searches the
 * ledger's names. A value the ledger no longer has (a deleted account, a link's payee) shows as a
 * chip too, so it can be removed here.
 */
function ValuesField({
  id,
  label,
  value,
  options,
  labelOf,
  onValueChange,
}: {
  id: string;
  label: string;
  value: readonly string[];
  options: readonly string[];
  labelOf: (value: string) => string;
  /** The values picked; undefined once none are. */
  onValueChange: (value: string[] | undefined) => void;
}) {
  const anchor = useComboboxAnchor();
  const items = [...new Set([...value, ...options])];
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Combobox
        multiple
        // Enter takes the first name that fits what is typed
        autoHighlight
        items={items}
        itemToStringLabel={labelOf}
        value={[...value]}
        onValueChange={(next: string[], details) => {
          // Base UI clears the picks on Escape; here Escape only closes the panel
          if (details.reason === "escape-key") {
            details.cancel();
            details.allowPropagation();
            return;
          }
          onValueChange(next.length ? next : undefined);
        }}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(values: string[]) =>
              values.map((picked) => <ComboboxChip key={picked}>{labelOf(picked)}</ComboboxChip>)
            }
          </ComboboxValue>
          <ComboboxChipsInput id={id} placeholder={value.length === 0 ? m.tx_filter_any() : ""} />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>{m.tx_filter_none_found()}</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {labelOf(item)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
