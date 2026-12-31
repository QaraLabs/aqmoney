import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { transactionFiltersSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { SchedulePage } from "./-components/schedule-page.tsx";

// Schedule (DESIGN.md, Schedule): every planned operation in one agenda. The filters, the day the
// calendar picked and what is open in the pane are in the URL.
export const Route = createFileRoute("/(app)/schedule/")({
  validateSearch: z.object({
    ...transactionFiltersSchema,
    /** The day picked in the calendar: the agenda shows it, the rest stays. */
    day: optionalParam(z.iso.date()),
    /** The plan in the editor: a reminder id, or `new`. */
    plan: optionalParam(z.string().check(z.minLength(1))),
    /** An expense to copy into a new monthly plan. */
    copy: optionalParam(z.string().check(z.minLength(1))),
    /** The copied expense is paid once a year. */
    yearly: optionalParam(z.boolean()),
    /** A single planned occurrence (a reminder marker) open in its editor. */
    occurrence: optionalParam(z.string().check(z.minLength(1))),
    /** The planned occurrence (a reminder marker) being saved as a transaction. */
    record: optionalParam(z.string().check(z.minLength(1))),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.plan
            ? search.plan === "new"
              ? m.plan_new_title()
              : m.plan_edit_title()
            : search.occurrence
              ? m.plan_edit_occurrence()
              : search.record && m.plan_record(),
          m.nav_schedule(),
        ),
      },
    ],
  }),
  component: SchedulePage,
});
