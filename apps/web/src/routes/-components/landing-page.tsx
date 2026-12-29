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
import { JarsPicture, LayersPicture, MonthPicture } from "./landing-pictures.tsx";
import { LandingShot } from "./landing-shot.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

// The first screen for a reader with nothing on this device (DESIGN.md, Landing): what the app is
// for over the money parting into its categories, the app itself, then three drawings of what it does
// with that money, and where the data is kept. A reader with a stored token or the demo on never sees
// it (the `/` route sends them on).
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

      {/* isolated, so the flow stays between the page and its words */}
      <main className="relative isolate">
        <LandingFlow className="absolute inset-x-0 top-0 -z-1 h-150 w-full sm:h-162" />
        <Column className="flex flex-col items-center gap-6 pt-16 text-center sm:pt-28">
          <h1 className="max-w-[17ch] text-[clamp(34px,3.2vw+16px,60px)] leading-[1.06] font-medium tracking-[-0.04em] text-balance">
            {m.landing_title()}
          </h1>
          <p className={prose}>{m.landing_lead()}</p>
          <Actions />
        </Column>

        <Column className="pt-40 sm:pt-45">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-background">
            <LandingShot alt={m.landing_shot_alt({ name })} />
          </div>
        </Column>

        <div className="flex flex-col gap-32 pt-32 sm:gap-56 sm:pt-56">
          {/* the words stand over the low jars */}
          <Column className="relative">
            <Words
              title={m.landing_budget_title()}
              text={m.landing_budget_text()}
              className="lg:absolute lg:top-0 lg:left-8 lg:max-w-[46%]"
            />
            <JarsPicture className="h-80 max-lg:mt-12 sm:h-140" />
          </Column>

          <Column className="grid items-end gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
            <MonthPicture className="max-lg:order-last" />
            <Words title={m.landing_schedule_title()} text={m.landing_schedule_text()} />
          </Column>

          {/* the words stand in the room over the first months */}
          <div className="relative">
            <Column className="lg:absolute lg:inset-x-0 lg:top-0">
              <Words
                title={m.landing_networth_title()}
                text={m.landing_networth_text()}
                className="lg:max-w-[46%]"
              />
            </Column>
            <LayersPicture className="h-72 max-lg:mt-12 sm:h-140" />
          </div>

          <Column className="flex flex-col items-center gap-8 text-center">
            <Logo inverted={enabled} className="h-14" aria-hidden />
            <Words
              title={m.landing_data_title()}
              text={m.landing_data_text()}
              className="items-center"
            />
            <Actions />
          </Column>
        </div>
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
      <h2 className="max-w-[22ch] text-[clamp(30px,2.2vw+18px,48px)] leading-[1.08] font-medium tracking-[-0.035em] text-balance">
        {title}
      </h2>
      <p className={prose}>{text}</p>
    </div>
  );
}
