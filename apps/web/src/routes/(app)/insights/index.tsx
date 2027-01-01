import { createFileRoute, Navigate } from "@tanstack/react-router";
import { z } from "zod/mini";

import { usePhone } from "#/hooks/use-phone.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { InsightsPage } from "./-components/insights-page.tsx";

// Insights (DESIGN.md, Insights), a phone's longer view: the period, the side by category and the kind of account opened
// are in the URL. Without them: three months, expenses, and everything owned less everything owed.
export const Route = createFileRoute("/(app)/insights/")({
  validateSearch: z.object({
    range: optionalParam(z.enum(["month", "year", "all"])),
    kind: optionalParam(z.enum(["income"])),
    group: optionalParam(z.enum(ACCOUNT_GROUPS)),
    withoutEvents: optionalParam(z.boolean()),
  }),
  head: () => ({ meta: [{ title: documentTitle(m.tab_insights()) }] }),
  component: Insights,
});

// a wide screen has pages of its own for each part of it
function Insights() {
  return usePhone() ? <InsightsPage /> : <Navigate to="/net-worth" replace />;
}
