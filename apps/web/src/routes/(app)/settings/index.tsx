import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { periodSearchSchema } from "#/lib/period.ts";
import { m } from "#/shared/i18n/messages.js";

import { SETTINGS_SECTIONS } from "./-lib/sections.ts";
import { SettingsPage } from "./-components/settings-page.tsx";

// The open section is in the URL, and so is the export's period (`lib/period.ts`; without it,
// all time).
export const Route = createFileRoute("/(app)/settings/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    section: z.catch(z.optional(z.enum(SETTINGS_SECTIONS)), undefined),
  }),
  head: () => ({ meta: [{ title: documentTitle(m.nav_settings()) }] }),
  component: SettingsPage,
});
