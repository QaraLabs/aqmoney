import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import { periodFromSearch, periodSearchSchema } from "@aqmoney/core/lib/period.ts";
import { periodLabel } from "@aqmoney/core/lib/period-label.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { pickFilters, transactionFiltersSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { TransactionsPage } from "./-components/transactions-page.tsx";
import {
  TRANSACTIONS_DEFAULT_PERIOD,
  TRANSACTIONS_PRESETS,
  transactionsRange,
} from "./-lib/view.ts";

// Everything a reader would share or come back to is in the URL: the period (a preset, or the
// first and last day: `lib/period.ts`; all time without one), the filters
// (`lib/transaction-filters.ts`), the search text, whether deleted rows are shown and the
// open transaction ("new" for a new one, `copy` to start from another).
//
// Planned operations are in Schedule: an older link to one (`planned`, `plan`, `record`) lands there.
export const Route = createFileRoute("/(app)/transactions/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    ...transactionFiltersSchema,
    withoutEvents: optionalParam(z.boolean()),
    q: optionalParam(z.string()),
    open: optionalParam(z.string().check(z.minLength(1))),
    copy: optionalParam(z.string().check(z.minLength(1))),
    // with `open=new`, the kind the new transaction starts as (the install's Add expense and Add income shortcuts)
    kind: optionalParam(z.enum(["expense", "income"])),
    // deleted rows in the list too (`deleted=true`), struck through and in no total
    deleted: optionalParam(z.boolean()),
    planned: optionalParam(z.string()),
    record: optionalParam(z.string().check(z.minLength(1))),
    plan: optionalParam(z.string().check(z.minLength(1))),
  }),
  beforeLoad: ({ search }) => {
    const { planned, plan, record } = search;
    if ((planned ?? plan ?? record) === undefined) {
      return;
    }
    redirect({
      to: "/schedule",
      search: { ...pickFilters(search), plan, record },
      replace: true,
      throw: true,
    });
  },
  head: ({ match: { search } }) => {
    const today = isoDate(new Date());
    const period = periodFromSearch(search, {
      presets: TRANSACTIONS_PRESETS,
      fallback: TRANSACTIONS_DEFAULT_PERIOD,
      today,
    });
    const range = transactionsRange(period, { today, first: null });
    return {
      meta: [
        {
          title: documentTitle(
            search.open && (search.open === "new" ? m.editor_title_new() : m.editor_title_edit()),
            m.nav_transactions(),
            periodLabel(period, range, today, getLocale()),
            search.q && m.title_search({ query: search.q }),
          ),
        },
      ],
    };
  },
  component: TransactionsPage,
});
