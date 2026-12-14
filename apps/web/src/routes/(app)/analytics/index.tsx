import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { compareSearch } from "#/lib/compare.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { currentMonth, monthSchema, PERIOD_UNITS, unitStart } from "#/lib/month.ts";
import { unitName } from "#/lib/period-label.ts";
import { reportFiltersSchema } from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { TREND_RANGES } from "../trends/-lib/view.ts";
import { BreakdownPage } from "./-components/breakdown-page.tsx";
import { BREAKDOWN_CHARTS, BREAKDOWN_GROUPINGS, BREAKDOWN_KINDS } from "./-lib/view.ts";

// Breakdown (DESIGN.md, Breakdown): every choice on it is in the URL, so a view can be shared and
// comes back on reload. `month` anchors the period whatever its `unit`: a quarter or a year is the
// one that month falls in, so going back to months lands on it. Without them: this month's expenses by category as a donut.
//
// Breakdown and Trends were once tabs of one Analytics page, `?tab=trends`. Such a link still
// opens Trends, with its range and the selected account; `tab` is read only for that.
export const Route = createFileRoute("/(app)/analytics/")({
  validateSearch: z.object({
    ...reportFiltersSchema,
    month: z.catch(z.optional(monthSchema), undefined),
    unit: z.catch(z.optional(z.enum(PERIOD_UNITS)), undefined),
    // what the period is compared with; without it, nothing (`#/lib/compare.ts`)
    compare: compareSearch,
    kind: z.catch(z.optional(z.enum(BREAKDOWN_KINDS)), undefined),
    by: z.catch(z.optional(z.enum(BREAKDOWN_GROUPINGS)), undefined),
    chart: z.catch(z.optional(z.enum(BREAKDOWN_CHARTS)), undefined),
    // expenses only on categories ZenMoney marks as optional; ignored for income
    optional: z.catch(z.optional(z.boolean()), undefined),
    tab: z.catch(z.optional(z.enum(["breakdown", "trends"])), undefined),
    range: z.catch(z.optional(z.enum(TREND_RANGES)), undefined),
  }),
  beforeLoad: ({ search }) => {
    if (search.tab === "trends")
      throw redirect({
        to: "/trends",
        search: { accounts: search.accounts, range: search.range },
        replace: true,
      });
    if (search.tab !== undefined || search.range !== undefined)
      throw redirect({
        to: "/analytics",
        search: { ...search, tab: undefined, range: undefined },
        replace: true,
      });
  },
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
