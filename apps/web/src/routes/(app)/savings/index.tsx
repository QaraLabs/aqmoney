import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "#/lib/month.ts";
import {
  periodFromSearch,
  periodSearchSchema,
  RANGE_PRESETS,
  resolvePeriod,
  SAVINGS_DEFAULT_PERIOD,
} from "#/lib/period.ts";
import { periodLabel } from "#/lib/period-label.ts";
import { getLocale } from "#/shared/i18n/runtime.js";
import { m } from "#/shared/i18n/messages.js";

import { SavingsPage } from "./-components/savings-page.tsx";
import { GROWTH_VIEWS, WATERFALL_KINDS } from "./-lib/view.ts";

// The period (a preset, or the first and last day: `lib/period.ts`), the display currency (its
// code), the growth chart's split and the waterfall bar or account opened are in the URL, so a view can be
// shared and comes back on reload. Without them: the year to date, in the main currency, as one
// total.
export const Route = createFileRoute("/(app)/savings/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    currency: z.catch(z.optional(z.string().check(z.regex(/^[A-Za-z0-9]{2,10}$/))), undefined),
    view: z.catch(z.optional(z.enum(GROWTH_VIEWS)), undefined),
    bucket: z.catch(z.optional(z.enum(WATERFALL_KINDS)), undefined),
    /** The savings account open in its sheet. */
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  head: ({ match: { search } }) => {
    const today = isoDate(new Date());
    const period = periodFromSearch(search, {
      presets: RANGE_PRESETS,
      fallback: SAVINGS_DEFAULT_PERIOD,
      today,
    });
    const range = resolvePeriod(period, { today, first: null });
    return {
      meta: [
        { title: documentTitle(m.nav_savings(), periodLabel(period, range, today, getLocale())) },
      ],
    };
  },
  component: SavingsPage,
});
