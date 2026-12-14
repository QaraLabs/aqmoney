import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, currentYear, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { PlanPage } from "./-components/plan-page.tsx";

// Plans (DESIGN.md, Plans): a month's budget by category, or the year's budget as a table. The
// view, the budget's month and side and the table's year are in the URL. Without them: this
// month's budget, this year.
//
// Planned operations moved to Transactions. A link from when they were here still lands: a plan
// open in its editor (`open`) opens there, and `view=planned` opens Transactions' list, which
// shows them; plain `/plan` is the budget.
export const Route = createFileRoute("/(app)/plan/")({
  validateSearch: z.object({
    view: z.catch(z.optional(z.enum(["budget", "calendar", "year", "planned"])), undefined),
    month: z.catch(z.optional(monthSchema), undefined),
    kind: z.catch(z.optional(z.enum(["income"])), undefined),
    year: z.catch(z.optional(z.int().check(z.minimum(1970), z.maximum(2100))), undefined),
    /** An old link's plan in the editor: a reminder id, or `new`. */
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  beforeLoad: ({ search }) => {
    if (search.open !== undefined || search.view === "planned") {
      throw redirect({
        to: "/transactions",
        search: { accounts: search.accounts, plan: search.open },
        replace: true,
      });
    }
  },
  head: ({ match: { search } }) => ({
    meta: [
      {
        title:
          search.view === "year"
            ? documentTitle(m.nav_plan(), m.plan_year(), String(search.year ?? currentYear()))
            : search.view === "calendar"
              ? documentTitle(
                  m.nav_plan(),
                  m.plan_calendar_title(),
                  formatMonth(search.month ?? currentMonth(), getLocale()),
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
