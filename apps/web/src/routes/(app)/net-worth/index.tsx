import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import {
  periodFromSearch,
  periodSearchSchema,
  RANGE_PRESETS,
  resolvePeriod,
  NET_WORTH_DEFAULT_PERIOD,
} from "@aqmoney/core/lib/period.ts";
import { periodLabel } from "@aqmoney/core/lib/period-label.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { NetWorthPage } from "./-components/net-worth-page.tsx";
import { WATERFALL_KINDS } from "./-lib/view.ts";

// The period (a preset, or the first and last day: `lib/period.ts`), the currency (its code), and the savings
// figure or account opened are in the URL, so a view can be shared and comes back on reload. Without them: the past 12 months, in the main currency.
export const Route = createFileRoute("/(app)/net-worth/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    currency: optionalParam(z.string().check(z.regex(/^[A-Za-z0-9]{2,10}$/))),
    bucket: optionalParam(z.enum(WATERFALL_KINDS)),
    /** The savings account open in its sheet. */
    open: optionalParam(z.string().check(z.minLength(1))),
  }),
  head: ({ match: { search } }) => {
    const today = isoDate(new Date());
    const period = periodFromSearch(search, {
      presets: RANGE_PRESETS,
      fallback: NET_WORTH_DEFAULT_PERIOD,
      today,
    });
    const range = resolvePeriod(period, { today, first: null });
    return {
      meta: [
        { title: documentTitle(m.nav_networth(), periodLabel(period, range, today, getLocale())) },
      ],
    };
  },
  component: NetWorthPage,
});
