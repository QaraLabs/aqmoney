import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { CategoriesPage } from "./-components/categories-page.tsx";

// The open category is in the URL ("new" for a new one), so a link or a reload opens it again and
// Back closes it.
export const Route = createFileRoute("/(app)/settings/categories/")({
  validateSearch: z.object({
    open: optionalParam(z.string().check(z.minLength(1))),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.open && (search.open === "new" ? m.categories_new() : m.category_edit()),
          m.categories_title(),
          m.nav_settings(),
        ),
      },
    ],
  }),
  component: CategoriesPage,
});
