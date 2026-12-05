import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "#/lib/month.ts";
import { periodFromSearch, periodSearchSchema } from "#/lib/period.ts";
import { periodLabel } from "#/lib/period-label.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { TransactionsPage } from "./-components/transactions-page.tsx";
import {
  TRANSACTIONS_DEFAULT_PERIOD,
  TRANSACTIONS_PRESETS,
  transactionsRange,
} from "./-lib/view.ts";

// Everything a reader would share or come back to is in the URL: the period (a preset, or the
// first and last day: `lib/period.ts`; all time without one), the
// search text with its filters, whether deleted rows are shown, the Summary pane, and the open transaction ("new" for a new one, `copy` to start from another).
export const Route = createFileRoute("/(app)/transactions/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    q: z.catch(z.optional(z.string()), undefined),
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    copy: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    // deleted rows in the list too (`deleted=true`), struck through and in no total
    deleted: z.catch(z.optional(z.boolean()), undefined),
    // the Summary pane beside the list, while no transaction is open
    summary: z.catch(z.optional(z.boolean()), undefined),
  }),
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
