import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "#/lib/month.ts";
import {
  periodFromSearch,
  periodSearchSchema,
  RANGE_PRESETS,
  resolvePeriod,
  TRENDS_DEFAULT_PERIOD,
} from "#/lib/period.ts";
import { periodLabel } from "#/lib/period-label.ts";
import { reportFiltersSchema } from "#/lib/transaction-filters.ts";
import { getLocale } from "#/shared/i18n/runtime.js";
import { m } from "#/shared/i18n/messages.js";

import { TrendsPage } from "./-components/trends-page.tsx";
import { FORECAST_AHEADS, TREND_RANGES, TREND_TABS } from "./-lib/view.ts";

// Trends (DESIGN.md, Trends): the period (a preset, or the first and last day: `lib/period.ts`) is
// in the URL, so a view can be shared and comes back on reload. Without it: the past 12 months.
// `ahead` is how far the forecast looks (6m, 1y, 2y, 5y); without it, a year.
// A link from before the picker says `range=1Y|3Y|All`; it opens the same preset.
export const Route = createFileRoute("/(app)/trends/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    ...reportFiltersSchema,
    tab: z.catch(z.optional(z.enum(TREND_TABS)), undefined),
    range: z.catch(z.optional(z.enum(TREND_RANGES)), undefined),
    ahead: z.catch(z.optional(z.enum(FORECAST_AHEADS)), undefined),
  }),
  beforeLoad: ({ search }) => {
    if (search.range === undefined) return;
    const period = ({ "1Y": undefined, "3Y": "3y", All: "all" } as const)[search.range];
    throw redirect({
      to: "/trends",
      search: { ...search, range: undefined, period },
      replace: true,
    });
  },
  head: ({ match: { search } }) => {
    const today = isoDate(new Date());
    const period = periodFromSearch(search, {
      presets: RANGE_PRESETS,
      fallback: TRENDS_DEFAULT_PERIOD,
      today,
    });
    const range = resolvePeriod(period, { today, first: null, unit: "month" });
    return {
      meta: [
        { title: documentTitle(m.nav_trends(), periodLabel(period, range, today, getLocale())) },
      ],
    };
  },
  component: TrendsPage,
});
