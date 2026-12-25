import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, currentYear, monthSchema } from "#/lib/month.ts";
import { transactionFiltersSchema } from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { PlanPage } from "./-components/plan-page.tsx";

// Plans (DESIGN.md, Plans): the budget, a month of it by category or the year as a table, and the
// schedule of planned operations. The part, the budget's month and side, the table's year, the day
// the schedule's calendar picked, the filters and what is open in the pane are in the URL. Without
// them: this month's budget, this year.
//
// Older links still land: `view=calendar` and `view=planned` are the schedule, and `open` was a
// plan in its editor.
export const Route = createFileRoute("/(app)/plan/")({
  validateSearch: z.object({
    ...transactionFiltersSchema,
    view: z.catch(
      z.optional(z.enum(["budget", "schedule", "year", "calendar", "planned"])),
      undefined,
    ),
    month: z.catch(z.optional(monthSchema), undefined),
    kind: z.catch(z.optional(z.enum(["income"])), undefined),
    year: z.catch(z.optional(z.int().check(z.minimum(1970), z.maximum(2100))), undefined),
    /** The day picked in the schedule's calendar: the agenda shows it, the rest stays. */
    day: z.catch(z.optional(z.iso.date()), undefined),
    /** The plan in the editor: a reminder id, or `new`. */
    plan: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    /** A single planned occurrence (a reminder marker) open in its editor. */
    occurrence: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    /** The planned occurrence (a reminder marker) being saved as a transaction. */
    record: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    /** An older link's `plan`. */
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  beforeLoad: ({ search: { open, ...search } }) => {
    const plan = search.plan ?? open;
    const old = open !== undefined || search.view === "calendar" || search.view === "planned";
    // what opens in the pane opens beside the agenda
    const detached =
      (plan ?? search.occurrence ?? search.record) !== undefined && search.view !== "schedule";
    if (old || detached) {
      throw redirect({ to: "/plan", search: { ...search, view: "schedule", plan }, replace: true });
    }
  },
  head: ({ match: { search } }) => ({
    meta: [
      {
        title:
          search.view === "year"
            ? documentTitle(m.nav_plan(), m.plan_year(), String(search.year ?? currentYear()))
            : search.view === "schedule"
              ? documentTitle(
                  search.plan
                    ? search.plan === "new"
                      ? m.plan_new_title()
                      : m.plan_edit_title()
                    : search.occurrence
                      ? m.plan_edit_occurrence()
                      : search.record && m.plan_record(),
                  m.nav_plan(),
                  m.plan_schedule(),
                )
              : documentTitle(
                  m.nav_plan(),
                  m.plan_budget(),
                  search.kind === "income" ? m.overview_income() : m.overview_expenses(),
                  formatMonth(search.month ?? currentMonth(), getLocale()),
                ),
      },
    ],
  }),
  component: PlanPage,
});
