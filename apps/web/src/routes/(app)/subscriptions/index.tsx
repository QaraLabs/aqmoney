import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";
import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { requireLab } from "../-lib/require-lab.ts";
import { SubscriptionsPage } from "./-components/subscriptions-page.tsx";

export const Route = createFileRoute("/(app)/subscriptions/")({
  validateSearch: z.object({ open: optionalParam(z.string()) }),
  beforeLoad: () => requireLab("subscriptions"),
  head: () => ({ meta: [{ title: documentTitle(m.nav_subscriptions()) }] }),
  component: SubscriptionsPage,
});
