import { useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { EXCLUDE_KEYS, isExcludable } from "@aqmoney/core/filters/filter-fields.ts";
import type { FilterField, ValueField } from "@aqmoney/core/filters/filter-fields.ts";
import { activeFilters, pickFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";

// The filters of a screen (DESIGN.md, Filter bar), read from the URL and written back to it, and
// which pill's menu is open. Each opening of a menu is one history entry however many values are
// ticked in it (`filtering`, `#/lib/navigation.ts`); a pill's remove button is one of its own.

/** A pill with a menu: a field's values, or the switches under More. */
type PanelField = ValueField | "more";

interface Panel {
  readonly field: PanelField;
  readonly exclude: boolean;
  /** This opening of the menu. */
  readonly session: string;
}

// Optional spending is a Breakdown setting, not a transaction search parameter.
type FilterValues = TransactionFilters & { readonly optional?: boolean | undefined };

export interface Filters {
  /** The filters this screen offers. */
  readonly fields: ReadonlyArray<FilterField>;
  readonly values: FilterValues;
  /** How many of them are on. */
  readonly count: number;
  readonly panel: Panel | null;
  readonly open: (field: PanelField, exclude?: boolean) => void;
  /** Closes the menu of this field; another that has opened since stays. */
  readonly close: (field: PanelField) => void;
  /** Writes the filters given, leaving the others as they are. */
  readonly change: (change: FilterValues) => void;
  /** Takes off every filter this screen offers; the period and the search text stay. */
  readonly clear: () => void;
}

const paramsOf = (field: FilterField) =>
  isExcludable(field) ? [field, EXCLUDE_KEYS[field]] : [field];

export function useFilters(fields: ReadonlyArray<FilterField>): Filters {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel | null>(null);
  const params: ReadonlyArray<string> = fields.flatMap(paramsOf);
  // only what this screen offers: another screen's params in the URL are not its filters
  const values = useMemo((): FilterValues => {
    const offered = new Set<string>(fields.flatMap(paramsOf));
    return Object.fromEntries(
      Object.entries({ ...pickFilters(search), optional: search.optional }).filter(([key]) =>
        offered.has(key),
      ),
    );
  }, [search, fields]);
  const change = (next: FilterValues) =>
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, ...next }),
      ...(panel && { state: { qm: { filtering: panel.session } } }),
    });
  return {
    fields,
    values,
    count: activeFilters(values) + (values.optional ? 1 : 0),
    panel,
    open: (field, exclude = false) =>
      setPanel((prev) => ({
        field,
        exclude,
        session: prev?.field === field ? prev.session : String(Date.now()),
      })),
    close: (field) => setPanel((prev) => (prev?.field === field ? null : prev)),
    change,
    clear: () => change(Object.fromEntries(params.map((key) => [key, undefined]))),
  };
}
