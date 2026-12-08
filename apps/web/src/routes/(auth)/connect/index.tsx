import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { m } from "#/shared/i18n/messages.js";

import { ConnectPage } from "./-components/connect-page.tsx";

export const Route = createFileRoute("/(auth)/connect/")({
  // `backend=aqmoney` opens the AqMoney sign-in
  validateSearch: z.object({
    backend: z.catch(z.optional(z.literal("aqmoney")), undefined),
  }),
  head: () => ({ meta: [{ title: `${m.connect_title()} · ${m.app_name()}` }] }),
  component: ConnectPage,
});
