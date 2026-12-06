import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { AQMONEY_SERVER, normalizeServer } from "#/shared/api/aqmoney/oauth.ts";
import { m } from "#/shared/i18n/messages.js";

import { SignUpPage } from "./-components/sign-up-page.tsx";

export const Route = createFileRoute("/(auth)/connect/signup/")({
  // the server the account is made on, as the connect screen checked it; anything else is ours
  validateSearch: z.object({
    server: z.catch(
      z.string().check(z.refine((server) => normalizeServer(server) === server)),
      AQMONEY_SERVER,
    ),
  }),
  head: () => ({ meta: [{ title: `${m.signup_title()} · ${m.app_name()}` }] }),
  component: SignUpPage,
});
