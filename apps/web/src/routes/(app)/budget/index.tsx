import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { currentMonth, currentYear, monthSchema } from "@aqmoney/core/lib/month.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { transactionFiltersSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { BudgetPage } from "./-components/budget-page.tsx";

// Budget (DESIGN.md, Budget): a month of limits by category, or the year as a table (`view=year`).
// The month, the year and the filters are in the URL. Without them: this month.
export const Route = createFileRoute("/(app)/budget/")({
  validateSearch: z.object({
    ...transactionFiltersSchema,
    view: optionalParam(z.enum(["year"])),
    // the side a phone shows, expenses without it; there is room for both elsewhere
    kind: optionalParam(z.enum(["income"])),
    month: optionalParam(monthSchema),
    year: optionalParam(z.int().check(z.minimum(1970), z.maximum(2100))),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.nav_budget(),
          search.view === "year"
            ? String(search.year ?? currentYear())
            : formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: BudgetPage,
});
