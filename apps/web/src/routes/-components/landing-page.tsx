import { ClientOnly, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { IoOpen } from "react-icons/io5";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { REPOSITORY } from "@aqmoney/core/lib/repository.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { LandingAfford } from "./landing-afford.tsx";
import { LandingAnswers } from "./landing-answers.tsx";
import { LandingPayees } from "./landing-payees.tsx";
import { LandingFlow } from "./landing-flow.tsx";
import { LandingJune } from "./landing-june.tsx";
import { LandingMonth } from "./landing-month.tsx";
import { Column, column, Words } from "./landing-parts.tsx";
import { LandingPlans } from "./landing-plans.tsx";
import { LandingReceipt } from "./landing-receipt.tsx";
import { LandingWorth } from "./landing-worth.tsx";

// The first screen for a reader with nothing on this device (DESIGN.md, Landing): what the app is
// for, written on the money parting into its categories, a month of payments sorted, and then
// what else it shows of that money, a picture each. A reader with a stored token or
// the demo on never sees it (the `/` route sends them on).
export function LandingPage() {
  const { name, enabled, tap } = useAppNameToggle();
  useEffect(() => {
    document.title = name;
  }, [name]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-background">
      <header>
        <Column className="flex h-18 items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5 rounded-md">
            <Logo inverted={enabled} className="h-5.5" aria-label={name} />
            <span className="type-title max-sm:hidden" aria-hidden>
              {name}
            </span>
          </a>
          {/* Pulled out by its padding on the right, so the GitHub link's text lines up with the
              column's edge. The switchers show this browser's choices, which the server does not
              know, so they render once the page is hydrated. */}
          <div className="-mr-3 flex items-center gap-1">
            <ClientOnly>
              <LanguageSwitcher variant="menu" />
              <ThemeSwitcher variant="menu" />
            </ClientOnly>
            <Button
              variant="quiet"
              size="sm"
              className="max-sm:hidden"
              render={<a href={REPOSITORY} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              {m.landing_nav_github()}
              <IoOpen data-icon="inline-end" />
            </Button>
          </div>
        </Column>
      </header>

      <main>
        <div className="flex min-h-[calc(100svh-(--spacing(18)))] flex-col justify-center pt-[6svh] pb-18">
          <LandingFlow title={m.landing_title()} lead={m.landing_lead()} className={column} />
          <Column className="flex flex-col items-start pt-8">
            <Actions />
          </Column>
        </div>

        <LandingMonth />

        <div className="flex flex-col gap-28 pt-24 sm:gap-48 sm:pt-32">
          <LandingAfford />
          <LandingPayees />
          <LandingReceipt />
          <LandingJune />
          <LandingPlans />
          <LandingWorth />
          <LandingAnswers />
          <Column className="flex flex-col items-start gap-6">
            <Words title={m.landing_start_title()} text={m.landing_start_text()} />
            <Actions demoFirst />
          </Column>
        </div>
      </main>

      {/* one quiet line, the name on the left as in the header */}
      <footer className="pt-28 sm:pt-44">
        <Column className="flex items-center justify-between gap-6 pb-8">
          <button
            type="button"
            className="-my-2 flex touch-manipulation items-center gap-2 py-2 type-label select-none"
            aria-pressed={enabled}
            onClick={tap}
          >
            <Logo inverted={enabled} className="h-4" aria-hidden />
            {name}
          </button>
          <p className="text-right type-label font-normal text-balance text-muted-foreground">
            {m.landing_footer_note()}
          </p>
        </Column>
      </footer>
    </div>
  );
}

/** The two ways in. The end of the page is about the demo, so there it comes first. */
function Actions({ demoFirst = false }: { demoFirst?: boolean }) {
  const signIn = (
    <Button
      size="lg"
      variant={demoFirst ? "secondary" : "default"}
      render={<Link to="/connect" />}
      nativeButton={false}
    >
      {m.landing_connect()}
    </Button>
  );
  const demo = (
    <Button
      size="lg"
      variant={demoFirst ? "default" : "secondary"}
      render={<Link to="/demo" />}
      nativeButton={false}
    >
      {m.connect_demo()}
    </Button>
  );
  return (
    <div className="flex justify-center gap-3 pt-2 max-sm:w-full max-sm:flex-col">
      {demoFirst ? demo : signIn}
      {demoFirst ? signIn : demo}
    </div>
  );
}
