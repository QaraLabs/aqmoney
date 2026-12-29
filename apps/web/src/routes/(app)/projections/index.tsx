import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { labs } from "@aqmoney/core/lib/device-preferences.ts";
import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { ProjectionsPage } from "./-components/projections-page.tsx";
import { SPANS } from "./-lib/view.ts";

// Projections (DESIGN.md, Projections). How far ahead it looks and the plan in the editor are in the
// URL. What the reader tries is not: amounts stay on this device (`lib/device-preferences.ts`).
export const Route = createFileRoute("/(app)/projections/")({
  validateSearch: z.object({
    years: optionalParam(z.literal(SPANS)),
    /** The plan in the editor: its id, or `new`. */
    plan: optionalParam(z.string().check(z.minLength(1))),
  }),
  // off, an old link leads to the switch that turns it on
  beforeLoad: () => {
    if (!labs.atom.get().includes("projections")) {
      redirect({ to: "/settings", search: { section: "labs" }, replace: true, throw: true });
    }
  },
  head: () => ({ meta: [{ title: documentTitle(m.nav_projections()) }] }),
  component: ProjectionsPage,
});
