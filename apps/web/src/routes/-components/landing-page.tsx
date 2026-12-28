import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { ClientOnly, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect } from "react";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { m } from "#/shared/i18n/messages.js";

import { LandingShot } from "./landing-shot.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

// The first screen for a reader with nothing on this device (design: `Track · Landing` in
// design/aqmoney.pen): what the app is in one line, connecting or the demo, the Overview, then
// two sections of the app's own cards from the demo: a bento of savings and net worth, and a grid
// of cards for spending and transactions. A reader with a stored token or the demo on never sees
// it (the `/` route sends them on). The page holds still: no entrance animations.
export function LandingPage() {
  const { name, enabled, tap } = useAppNameToggle();
  useEffect(() => {
    document.title = name;
  }, [name]);

  return (
    <div className="min-h-dvh bg-background">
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
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
          </div>
        </Column>
      </header>

      <main className="pb-24 sm:pb-40">
        <section className="pt-12 sm:pt-24">
          <Column className="flex flex-col items-center gap-6 text-center">
            <h1 className="max-w-3xl text-[clamp(40px,4.4vw+8px,72px)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">
              {m.landing_title()}
            </h1>
            <p className="max-w-xl text-lg/relaxed text-pretty text-muted-foreground">
              {m.landing_lead()}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2 max-sm:w-full max-sm:flex-col max-sm:*:w-full">
              <ConnectButton size="lg" />
              <DemoButton size="lg" />
            </div>
          </Column>
          <Column
            role="img"
            aria-label={m.landing_hero_alt({ name })}
            className="relative mt-16 pb-8 sm:mt-20 sm:pb-16"
          >
            {/* The laptop window with the phone overlapping its right edge; on a phone screen,
                where the laptop would be too small to read, only the phone. */}
            <div className="overflow-hidden rounded-2xl border border-border shadow-2xl max-sm:hidden sm:w-[88%]">
              <LandingShot name="overview" />
            </div>
            <div className="mx-auto w-[72%] rounded-[2.75rem] border border-outline-strong bg-surface-raised p-1.5 shadow-2xl sm:absolute sm:right-8 sm:bottom-0 sm:w-[24%]">
              {/* The screen keeps clear of the rounded corners, as a phone's safe areas do, so
                  neither the title nor the tab bar runs into the curve. */}
              <div className="overflow-hidden rounded-[2.4rem] bg-background pt-8 pb-4">
                <LandingShot name="phone" />
              </div>
            </div>
          </Column>
        </section>

        <Section title={m.landing_wealth_heading()} lead={m.landing_wealth_lead()}>
          <div className="flex flex-col gap-6">
            <Tile
              title={m.landing_savings_title()}
              text={m.landing_savings_text()}
              inset
              className="px-5 sm:px-[8.2%]"
            >
              <LandingShot name="savings" className="w-full" />
            </Tile>
            <div className="grid gap-6 md:grid-cols-2">
              <Tile
                title={m.landing_changes_title()}
                text={m.landing_changes_text()}
                cut
                faded
                inset
              >
                <LandingShot name="changes" className="w-full" />
              </Tile>
              <Tile title={m.landing_networth_title()} text={m.landing_networth_text()}>
                <LandingShot name="networth" className="w-[92%]" />
              </Tile>
            </div>
          </div>
        </Section>

        <Section title={m.landing_spending_heading()} lead={m.landing_spending_lead()}>
          <div className="grid gap-x-6 gap-y-12 md:grid-cols-2 md:gap-y-16">
            <Card title={m.landing_breakdown_title()} text={m.landing_breakdown_text()} faded>
              <LandingShot name="breakdown" className={cn(placed, "top-0")} />
            </Card>
            <Card title={m.landing_trends_title()} text={m.landing_trends_text()} faded>
              <LandingShot name="trends" className={cn(placed, "top-0")} />
            </Card>
            <Card title={m.landing_month_title()} text={m.landing_month_text()}>
              <LandingShot name="month" className={cn(placed, "top-[22.5%]")} />
            </Card>
            <Card title={m.landing_transactions_title()} text={m.landing_transactions_text()} faded>
              <LandingShot
                name="editor"
                className="absolute top-[9%] left-[14.3%] w-[71.4%] max-w-none rounded-t-2xl border border-b-0 border-border"
              />
            </Card>
          </div>
        </Section>
      </main>

      <footer className="border-t border-border">
        <Column className="flex flex-wrap items-center justify-between gap-4 py-8">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className="-my-2 flex touch-manipulation items-center gap-1.5 self-start py-2 type-label select-none"
              aria-pressed={enabled}
              onClick={tap}
            >
              {enabled && <Logo inverted className="h-4" aria-hidden />}
              {name}
            </button>
            <p className="type-label font-normal text-muted-foreground">
              {m.landing_footer_note()}
            </p>
          </div>
        </Column>
      </footer>
    </div>
  );
}

// The page's column: 1200px on a laptop, with the gutter shrinking on smaller screens.
function Column({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-300 px-4 sm:px-8", className)} {...props} />;
}

// A screenshot in a card's stage: as wide as the app card it shows, with the stage's margin on
// both sides, and running out of the stage at the bottom.
const placed = "absolute left-[7.8%] w-[84.4%] max-w-none";

// The fade a screenshot runs into where the stage cuts it, so no row ends in half a line.
const fade =
  "pointer-events-none absolute inset-x-0 bottom-0 h-[27%] bg-linear-to-t from-background to-transparent";

// One section of the page: a centred heading with a line under it, then its screenshots.
function Section({
  title,
  lead,
  children,
}: {
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <Column className="flex flex-col gap-10 pt-24 sm:gap-16 sm:pt-44">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 text-center">
        <h2 className="text-[clamp(28px,2.4vw+12px,44px)] leading-tight font-medium tracking-[-0.03em] text-balance">
          {title}
        </h2>
        <p className="text-lg/relaxed text-pretty text-muted-foreground">{lead}</p>
      </div>
      {children}
    </Column>
  );
}

// A bento tile: the name and a line at the top, the screenshot under them. `cut` lets the
// screenshot run out of the tile at the bottom, `faded` fades it there. A screenshot of a whole
// card carries the card's own padding, so the text is `inset` to line up with what is in it.
function Tile({
  title,
  text,
  cut = false,
  faded = false,
  inset = false,
  className,
  children,
}: {
  title: string;
  text: string;
  cut?: boolean;
  inset?: boolean;
  faded?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <article
      className={cn(
        "relative flex flex-col gap-6 overflow-hidden rounded-3xl border border-border px-5 pt-8 sm:gap-7 sm:px-11 sm:pt-11",
        !cut && "pb-8 sm:pb-10",
        className,
      )}
    >
      <Caption title={title} text={text} className={cn(inset && "sm:px-6")} />
      {children}
      {faded && <div className={fade} />}
    </article>
  );
}

// A card of the grid: the screenshot on an outlined stage, the name and a line under it.
function Card({
  title,
  text,
  faded = false,
  children,
}: {
  title: string;
  text: string;
  faded?: boolean;
  children: React.ReactNode;
}) {
  return (
    <article className="flex flex-col gap-6">
      <div className="relative aspect-[588/440] overflow-hidden rounded-3xl border border-border">
        {children}
        {faded && <div className={fade} />}
      </div>
      <Caption title={title} text={text} className="px-1" />
    </article>
  );
}

function Caption({ title, text, className }: { title: string; text: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <h3 className="text-xl leading-tight font-medium tracking-tight">{title}</h3>
      <p className="type-body text-pretty text-muted-foreground">{text}</p>
    </div>
  );
}

function ConnectButton({ size }: { size: "sm" | "lg" }) {
  return (
    <Button size={size} render={<Link to="/connect" />} nativeButton={false}>
      {m.landing_connect()}
    </Button>
  );
}

function DemoButton({ size }: { size: "sm" | "lg" }) {
  return (
    <Button size={size} variant="secondary" render={<Link to="/demo" />} nativeButton={false}>
      {m.connect_demo()}
    </Button>
  );
}
