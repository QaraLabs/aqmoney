import { createFileRoute, Navigate } from "@tanstack/react-router";
import { z } from "zod/mini";

import { usePhone } from "#/hooks/use-phone.ts";
import { compareSearch } from "@aqmoney/core/lib/compare.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { formatDate, formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { currentMonth, monthSchema } from "@aqmoney/core/lib/month.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { reportFiltersSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { OverviewPage } from "./-components/overview-page.tsx";

// The month on show, the filters, what it is compared with and a day picked on its chart are in the
// URL; without a month, the current one.
export const Route = createFileRoute("/(app)/overview/")({
  validateSearch: z.object({
    ...reportFiltersSchema,
    month: optionalParam(monthSchema),
    // what the month is compared with; without it, nothing (`#/lib/compare.ts`)
    compare: compareSearch,
    // a day picked on the spending chart: the list shows its transactions
    day: optionalParam(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))),
    // the last day of a range dragged on the chart; `day` is its first
    to: optionalParam(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))),
    // Overlay lines are independent of category filters.
    series: optionalParam(z.array(z.string())),
    // a transaction from the list, open in the editor over the Overview
    open: optionalParam(z.string().check(z.minLength(1))),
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
  component: Overview,
});

// a phone's first screen is the transactions, under the balance and the accounts
function Overview() {
  const { accounts } = Route.useSearch();
  return usePhone() ? (
    <Navigate to="/transactions" search={{ accounts }} replace />
  ) : (
    <OverviewPage />
  );
}
