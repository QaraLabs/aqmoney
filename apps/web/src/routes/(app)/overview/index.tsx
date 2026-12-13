import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { compareSearch } from "#/lib/compare.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { formatDate, formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { reportFiltersSchema } from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { OverviewPage } from "./-components/overview-page.tsx";

// The month on show, the filters, a day picked on its chart, the categories drawn on it and the
// transaction search are in the URL; without a month, the current one.
export const Route = createFileRoute("/(app)/overview/")({
  validateSearch: z.object({
    ...reportFiltersSchema,
    month: z.catch(z.optional(monthSchema), undefined),
    // what the month is compared with; without it, nothing (`#/lib/compare.ts`)
    compare: compareSearch,
    // a day picked on the spending chart: the list shows its transactions
    day: z.catch(z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))), undefined),
    // the search over the month's list, as on Transactions (DESIGN.md, Transaction search)
    // the last day of a range dragged on the chart; `day` is its first
    to: z.catch(z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))), undefined),
    q: z.catch(z.optional(z.string()), undefined),
    // categories drawn beside the month's spending line: top-level category ids
    series: z.catch(z.optional(z.array(z.string())), undefined),
    // a transaction from the list, open in the editor over the Overview
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.open && m.editor_title_edit(),
          m.nav_overview(),
          search.day
            ? search.to
              ? `${formatDate(search.day, getLocale())} – ${formatDate(search.to, getLocale())}`
              : formatDate(search.day, getLocale())
            : formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: OverviewPage,
});
