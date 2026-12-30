import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { currentYear } from "@aqmoney/core/lib/month.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { WrappedPage } from "./-components/wrapped-page.tsx";

// Year Wrapped (DESIGN.md, Year Wrapped): the year is in the URL, this one without it.
export const Route = createFileRoute("/(app)/wrapped/")({
  validateSearch: z.object({
    year: optionalParam(z.int().check(z.gte(1900), z.lte(2199))),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      { title: documentTitle(m.wrapped_title({ year: String(search.year ?? currentYear()) })) },
    ],
  }),
  component: WrappedPage,
});
