import { createFileRoute } from "@tanstack/react-router";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { CallbackPage } from "./-components/callback-page.tsx";

// Where an AqMoney server's login page sends the reader back, with `code`, `state` and `iss` in the
// query. They are read once from the address, not as search params: the code is used and gone.
export const Route = createFileRoute("/(auth)/connect/callback/")({
  head: () => ({ meta: [{ title: `${m.callback_title()} · ${m.app_name()}` }] }),
  component: CallbackPage,
});
