import { createFileRoute } from "@tanstack/react-router";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { BanksPage } from "./-components/banks-page.tsx";

export const Route = createFileRoute("/(app)/settings/banks/")({
  head: () => ({ meta: [{ title: documentTitle(m.banks_title(), m.nav_settings()) }] }),
  component: BanksPage,
});
