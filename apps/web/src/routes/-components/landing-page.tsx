import { ClientOnly, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect } from "react";
import { IoOpen } from "react-icons/io5";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { m } from "#/shared/i18n/messages.js";

import { LandingFlow } from "./landing-flow.tsx";
import { LandingMonth } from "./landing-month.tsx";
import { LandingShot } from "./landing-shot.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

// The first screen for a reader with nothing on this device (DESIGN.md, Landing): what the app is
// for over the money parting into its categories, a month of payments sorted, a card from each of
// three screens, the whole app, and where the data is kept. A reader with a stored token or the demo
// on never sees it (the `/` route sends them on).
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
        {/* isolated, so the flow stays between the page and its words */}
        <div className="relative isolate flex min-h-[calc(100svh-(--spacing(18)))] items-center">
          <LandingFlow className="absolute inset-0 -z-1 size-full" />
          <Column className="flex flex-col items-center gap-6 pb-18 text-center">
            <h1 className="max-w-[17ch] text-[clamp(38px,4vw+18px,76px)] leading-[1.04] font-medium tracking-[-0.045em] text-balance">
              {m.landing_title()}
            </h1>
            {/* not muted: the flow behind it leaves muted text too little contrast */}
            <p className={cn(prose, "text-foreground")}>{m.landing_lead()}</p>
            <Actions />
          </Column>
        </div>

        <LandingMonth />

        <div className="flex flex-col gap-32 pt-24 sm:gap-60 sm:pt-40">
          <Column className="grid items-center gap-12 lg:grid-cols-[5fr_8fr] lg:gap-20">
            <Words title={m.landing_budget_title()} text={m.landing_budget_text()} />
            <div className="max-w-170">
              <LandingShot name="budget" alt="" />
            </div>
          </Column>

          <Column className="grid items-center gap-12 lg:grid-cols-[8fr_5fr] lg:gap-20">
            <div className="max-w-170 max-lg:order-last">
              <LandingShot name="schedule" alt="" />
            </div>
            <Words title={m.landing_schedule_title()} text={m.landing_schedule_text()} />
          </Column>

          <Column className="flex flex-col gap-12 sm:gap-20">
            <Words
              title={m.landing_networth_title()}
              text={m.landing_networth_text()}
              className="sm:items-center sm:text-center"
            />
            <div>
              <LandingShot name="networth" alt="" />
            </div>
          </Column>

          {/* the page turns into the app */}
          <div className="flex flex-col items-center gap-12 sm:gap-20">
            <Column className="flex justify-center text-center">
              <Heading>{m.landing_app_title()}</Heading>
            </Column>
            <div data-slot="landing-app" className="w-full">
              <div className="overflow-clip border-y border-border">
                <LandingShot name="overview" alt={m.landing_shot_alt({ name })} />
              </div>
            </div>
          </div>

          <Column className="flex flex-col items-center gap-8 text-center">
            <Words
              title={m.landing_data_title()}
              text={m.landing_data_text()}
              className="items-center"
            />
            <Actions />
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

/** The line under a sentence. */
const prose = "max-w-[46ch] text-lg/relaxed text-balance text-muted-foreground";

// The page's column: 1136px on a laptop, with the gutter shrinking on smaller screens.
function Column({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-300 px-4 sm:px-8", className)} {...props} />;
}

function Actions() {
  return (
    <div className="flex justify-center gap-3 pt-2 max-sm:w-full max-sm:flex-col">
      <Button size="lg" render={<Link to="/connect" />} nativeButton={false}>
        {m.landing_connect()}
      </Button>
      <Button size="lg" variant="secondary" render={<Link to="/demo" />} nativeButton={false}>
        {m.connect_demo()}
      </Button>
    </div>
  );
}

/** A section's one sentence and the line under it. */
function Words({ title, text, className }: { title: string; text: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <Heading>{title}</Heading>
      <p className={prose}>{text}</p>
    </div>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <h2 className="max-w-[20ch] text-[clamp(30px,2.2vw+18px,48px)] leading-[1.08] font-medium tracking-[-0.035em] text-balance">
      {children}
    </h2>
  );
}
