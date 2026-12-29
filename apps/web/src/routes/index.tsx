import { createFileRoute } from "@tanstack/react-router";

import { landingRedirectScript } from "#/lib/boot.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { LandingPage } from "./-components/landing-page.tsx";

// The landing page, the one page the build renders (vite.config.ts): it reads nothing from this
// device, so it is the same for every reader. A reader the app will let in (a stored token, or
// this tab's demo) is sent to the month overview by a head script, before the page paints.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ name: "description", content: m.landing_description() }],
    scripts: [{ children: landingRedirectScript }],
  }),
  component: LandingPage,
});
