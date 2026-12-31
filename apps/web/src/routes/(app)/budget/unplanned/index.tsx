import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { currentMonth, monthSchema } from "@aqmoney/core/lib/month.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { UnplannedPage } from "./-components/unplanned-page.tsx";

// What a side of the month took outside its limits (DESIGN.md, Budget): the screen a phone opens from
// Budget's Unplanned row. Without a month: this one; without a side: expenses.
export const Route = createFileRoute("/(app)/budget/unplanned/")({
  validateSearch: z.object({
    kind: optionalParam(z.enum(["income"])),
    month: optionalParam(monthSchema),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.budget_unplanned(),
          formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: UnplannedPage,
});
