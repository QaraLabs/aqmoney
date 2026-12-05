import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { compareSearch } from "#/lib/compare.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { TREND_RANGES } from "../trends/-lib/view.ts";
import { BreakdownPage } from "./-components/breakdown-page.tsx";
import { BREAKDOWN_CHARTS, BREAKDOWN_GROUPINGS, BREAKDOWN_KINDS } from "./-lib/view.ts";

// Breakdown (DESIGN.md, Breakdown): every choice on it is in the URL, so a view can be shared and
// comes back on reload. Without them: this month's expenses by category as a donut.
//
// Breakdown and Trends were once tabs of one Analytics page, `?tab=trends`. Such a link still
// opens Trends, with its range and the selected account; `tab` is read only for that.
export const Route = createFileRoute("/(app)/analytics/")({
  validateSearch: z.object({
    month: z.catch(z.optional(monthSchema), undefined),
    // what the month is compared with; without it, the month before (`#/lib/compare.ts`)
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
        search: { account: search.account, range: search.range },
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
          formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: BreakdownPage,
});
