import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { ConnectPage } from "./-components/connect-page.tsx";

export const Route = createFileRoute("/(auth)/connect/")({
  // `backend=zenmoney` opens the ZenMoney sign-in, `server` the one for the reader's own server. Its address is never
  // read from the URL: a link must not choose which server someone makes an account on.
  validateSearch: z.object({
    backend: optionalParam(z.enum(["zenmoney", "server"])),
  }),
  head: () => ({ meta: [{ title: `${m.connect_title()} · ${m.app_name()}` }] }),
  component: ConnectPage,
});
