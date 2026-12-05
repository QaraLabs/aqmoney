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
import { typeLabel } from "#/features/transaction-search/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { isPreset, rangeDays, type DateRange, type Period } from "#/lib/period.ts";
import { presetLabel } from "#/lib/period-label.ts";
import { TYPE_VALUES, withIncluded } from "#/lib/transaction-query.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  activeFilters,
  flagOn,
  listFilter,
  setFlag,
  withoutPanelFilters,
} from "../-lib/filters.ts";
import { TRANSACTIONS_DEFAULT_PERIOD, TRANSACTIONS_PRESETS } from "../-lib/view.ts";

// The filter panel (DESIGN.md, Filter panel): a point-and-click way to build what the search field
// takes typed. Filters beside the search opens it, a popover, or a sheet from the bottom on a phone.
// It holds no state of its own: every control reads the query and the period from the URL and
// writes them back, so a typed qualifier shows in the panel and a pick shows in the field.

const CUSTOM = "custom";

interface FilterPanelProps {
  ledger: Ledger;
  /** The search, the `q` param. */
  query: string;
  onQueryChange: (query: string) => void;
  period: Period;
  /** `period` resolved to dates. */
  range: DateRange;
  onPeriodChange: (period: Period) => void;
}

export function FilterPanel(props: FilterPanelProps) {
  const phone = !useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const count = activeFilters(props.query) + (props.period === TRANSACTIONS_DEFAULT_PERIOD ? 0 : 1);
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
  query,
  onQueryChange,
  period,
  range,
  onPeriodChange,
}: FilterPanelProps) {
  const types = listFilter(query, "type", TYPE_VALUES);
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
          value={types}
          onValueChange={(next) => onQueryChange(withIncluded(query, "type", next))}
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
        query={query}
        onQueryChange={onQueryChange}
        filterKey="account"
        options={ledger.accounts.map((a) => a.title)}
      />
      <ValuesField
        id="filter-category"
        label={m.search_key_category()}
        query={query}
        onQueryChange={onQueryChange}
        filterKey="category"
        options={ledger.tags.map((t) => t.title)}
      />
      <ValuesField
        id="filter-payee"
        label={m.search_key_payee()}
        query={query}
        onQueryChange={onQueryChange}
        filterKey="payee"
        options={ledger.merchants.map((p) => p.title)}
      />

      {/* What a row is or carries, one switch each. "Show deleted" joins them once the list can
          show deleted rows. */}
      <FieldGroup className="gap-3">
        <Field orientation="horizontal" className="justify-between">
          <FieldLabel htmlFor="filter-refund">{m.tx_filter_refunds()}</FieldLabel>
          <Switch
            id="filter-refund"
            checked={flagOn(query, "is", "refund")}
            onCheckedChange={(on) => onQueryChange(setFlag(query, "is", "refund", on))}
          />
        </Field>
        <Field orientation="horizontal" className="justify-between">
          <FieldLabel htmlFor="filter-receipt">{m.tx_filter_receipts()}</FieldLabel>
          <Switch
            id="filter-receipt"
            checked={flagOn(query, "has", "receipt")}
            onCheckedChange={(on) => onQueryChange(setFlag(query, "has", "receipt", on))}
          />
        </Field>
      </FieldGroup>

      <Button
        variant="secondary"
        disabled={activeFilters(query) === 0 && period === TRANSACTIONS_DEFAULT_PERIOD}
        onClick={() => {
          onQueryChange(withoutPanelFilters(query));
          onPeriodChange(TRANSACTIONS_DEFAULT_PERIOD);
        }}
      >
        {m.tx_filters_reset()}
      </Button>
    </FieldGroup>
  );
}

/**
 * Several values of one key (accounts, categories, payees): chips in a field that searches the
 * ledger's names. A value typed in the field that names nothing in the ledger shows as a chip too,
 * so it can be removed here.
 */
function ValuesField({
  id,
  label,
  query,
  onQueryChange,
  filterKey,
  options,
}: {
  id: string;
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
  filterKey: "account" | "category" | "payee";
  options: readonly string[];
}) {
  const anchor = useComboboxAnchor();
  const chosen = listFilter(query, filterKey, options);
  const items = [...new Set([...chosen, ...options])];
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Combobox
        multiple
        // Enter takes the first name that fits what is typed
        autoHighlight
        items={items}
        value={chosen}
        onValueChange={(next: string[]) => onQueryChange(withIncluded(query, filterKey, next))}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(values: string[]) =>
              values.map((value) => <ComboboxChip key={value}>{value}</ComboboxChip>)
            }
          </ComboboxValue>
          <ComboboxChipsInput id={id} placeholder={chosen.length === 0 ? m.tx_filter_any() : ""} />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>{m.tx_filter_none_found()}</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
