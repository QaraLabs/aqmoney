import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { compareSearch } from "@aqmoney/core/lib/compare.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { currentMonth, monthSchema, PERIOD_UNITS, unitStart } from "@aqmoney/core/lib/month.ts";
import { unitName } from "@aqmoney/core/lib/period-label.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { reportFiltersSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { BreakdownPage } from "./-components/breakdown-page.tsx";
import { BREAKDOWN_CHARTS, BREAKDOWN_GROUPINGS, BREAKDOWN_KINDS } from "./-lib/view.ts";

// Breakdown keeps the view in the URL and shares the repayment preference with Overview.
// `month` anchors the period whatever its `unit`: a quarter or a year is the
// one that month falls in, so going back to months lands on it. Without them: this month's expenses by category as a donut.
export const Route = createFileRoute("/(app)/analytics/")({
  validateSearch: z.object({
    ...reportFiltersSchema,
    withoutEvents: optionalParam(z.boolean()),
    month: optionalParam(monthSchema),
    unit: optionalParam(z.enum(PERIOD_UNITS)),
    // what the period is compared with; without it, nothing (`#/lib/compare.ts`)
    compare: compareSearch,
    kind: optionalParam(z.enum(BREAKDOWN_KINDS)),
    by: optionalParam(z.enum(BREAKDOWN_GROUPINGS)),
    chart: optionalParam(z.enum(BREAKDOWN_CHARTS)),
    // expenses only on categories ZenMoney marks as optional; ignored for income
    optional: optionalParam(z.boolean()),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.nav_breakdown(),
          search.kind === "income"
            ? m.overview_income()
            : search.optional
              ? m.analytics_optional_expenses()
              : m.overview_expenses(),
          unitName(
            unitStart(search.month ?? currentMonth(), search.unit ?? "month"),
            search.unit ?? "month",
            getLocale(),
          ),
        ),
      },
    ],
  }),
  component: BreakdownPage,
});
