import { ClientOnly, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect, useState } from "react";
import { IoOpen } from "react-icons/io5";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { m } from "#/shared/i18n/messages.js";

import { LandingFlow } from "./landing-flow.tsx";
import { LandingShot } from "./landing-shot.tsx";
import type { Screen } from "./landing-shot.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

// The first screen for a reader with nothing on this device (DESIGN.md, Landing). One line down the
// middle of the page: what the app is for, the money parting into its categories, what stays
// running into the app itself, and two plain statements. A reader with a stored token or the demo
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
        <Column className="flex flex-col items-center gap-6 pt-16 text-center sm:pt-28">
          <h1 className="max-w-[17ch] text-[clamp(34px,3.2vw+16px,60px)] leading-[1.06] font-medium tracking-[-0.04em] text-balance">
            {m.landing_title()}
          </h1>
          <p className={prose}>{m.landing_lead()}</p>
          <Actions />
        </Column>

        <LandingFlow className="mx-auto h-96 max-w-360 sm:h-150" />

        <Column>
          <AppWindow />
        </Column>

        <Column className="flex flex-col items-center gap-28 pt-28 text-center sm:gap-44 sm:pt-44">
          <Statement title={m.landing_data_title()} text={m.landing_data_text()} />
          <Statement title={m.landing_anywhere_title()} text={m.landing_anywhere_text()} />
          <div className="flex flex-col items-center gap-8">
            <Logo inverted={enabled} className="h-16" aria-hidden />
            <Actions />
          </div>
        </Column>
      </main>

      <footer className="pt-28 sm:pt-44">
        <Column className="flex flex-col items-center gap-1 pb-10 text-center">
          <button
            type="button"
            className="-my-2 flex touch-manipulation items-center gap-1.5 py-2 type-label select-none"
            aria-pressed={enabled}
            onClick={tap}
          >
            {enabled && <Logo inverted className="h-4" aria-hidden />}
            {name}
          </button>
          <p className="type-label font-normal text-muted-foreground">{m.landing_footer_note()}</p>
        </Column>
      </footer>
    </div>
  );
}

/** The line under a heading and under the window. */
const prose = "max-w-[52ch] text-lg/relaxed text-balance text-muted-foreground";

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

function Statement({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col items-center gap-6">
      <h2 className="max-w-[24ch] text-[clamp(28px,1.6vw+20px,42px)] leading-[1.12] font-medium tracking-[-0.035em] text-balance">
        {title}
      </h2>
      <p className={prose}>{text}</p>
    </section>
  );
}

/** The app at its real size, and its main screens by name: picking one shows it and says what it is. */
function AppWindow() {
  const screens: ReadonlyArray<{ screen: Screen; name: string; text: string }> = [
    { screen: "overview", name: m.nav_overview(), text: m.landing_overview_text() },
    { screen: "breakdown", name: m.nav_breakdown(), text: m.landing_breakdown_text() },
    { screen: "budget", name: m.nav_budget(), text: m.landing_budget_text() },
    { screen: "schedule", name: m.nav_schedule(), text: m.landing_schedule_text() },
    { screen: "networth", name: m.nav_networth(), text: m.landing_networth_text() },
    { screen: "transactions", name: m.nav_transactions(), text: m.landing_transactions_text() },
  ];
  const [shown, setShown] = useState<Screen>("overview");
  return (
    <Tabs value={shown} onValueChange={setShown} className="relative items-center gap-8">
      <div className="aspect-[780/1200] w-full overflow-hidden rounded-2xl border border-border bg-background sm:aspect-[1704/1080]">
        {screens.map(({ screen, name }) => (
          <TabsContent key={screen} value={screen}>
            <LandingShot screen={screen} alt={m.landing_shot_alt({ screen: name })} />
          </TabsContent>
        ))}
      </div>
      <TabsList className="max-sm:h-auto max-sm:flex-wrap max-sm:rounded-3xl max-sm:*:h-control-sm">
        {screens.map(({ screen, name }) => (
          <TabsTrigger key={screen} value={screen}>
            {name}
          </TabsTrigger>
        ))}
      </TabsList>
      {/* the lines share one cell, so the page keeps its height as they change */}
      <div className="grid justify-items-center text-center *:col-start-1 *:row-start-1">
        {screens.map(({ screen, text }) => (
          <p key={screen} className={cn(prose, screen !== shown && "invisible")}>
            {text}
          </p>
        ))}
      </div>
    </Tabs>
  );
}
