import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  IoChevronBack,
  IoChevronForward,
  IoClose,
  IoPause,
  IoPlay,
  IoRefresh,
  IoWarning,
} from "react-icons/io5";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, useCanGoBack, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { useMemo, useRef, useState } from "react";

import { PeriodStepper } from "#/components/period-stepper.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { isElement } from "#/lib/dom.ts";
import { currentYear, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { posterOf, POSTERS, posterStyle } from "../-lib/posters.ts";
import type { Poster } from "../-lib/posters.ts";
import { yearOf, yearStart, yearWrapped } from "../-lib/wrapped.ts";
import { BoardCard } from "./wrapped-board.tsx";
import { CoverCard, useWorthHidden, WrappedCardBody } from "./wrapped-cards.tsx";

// Year Wrapped (DESIGN.md, Year Wrapped): a show over the app, one finding to a screen, each on a
// colour of its own. It plays by itself until paused. It is a dialog, so the screen behind is out of
// reach and Esc leaves; while it is open the app's own shortcuts are off, the arrows turn the cards
// and Space stops and starts them.

const route = getRouteApi("/(app)/wrapped/");

/** A drag this far sideways turns the card. */
const SWIPE_PX = 48;

export function WrappedPage() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const popup = useRef<HTMLDivElement>(null);
  const leave = () =>
    canGoBack ? router.history.back() : void router.navigate({ to: "/overview", replace: true });
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && leave()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          ref={popup}
          // focus rests on the cards, not on the first control in the bar
          initialFocus={popup}
          data-slot="wrapped"
          className="fixed inset-0 z-50 flex flex-col overflow-clip bg-background text-foreground outline-none"
        >
          <HotkeysProvider scope="wrapped" exclusive>
            <Wrapped />
          </HotkeysProvider>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Wrapped() {
  const state = useLedger();
  const first = useFirstMonth();
  const { year: asked } = route.useSearch();
  const now = currentYear();
  const year = Math.min(asked ?? now, now);
  const base = state.ledger?.instruments.get(state.ledger.currency);

  if (state.status === "error") {
    return (
      <Frame year={year} now={now} first={first}>
        <Alert variant="destructive" className="m-auto max-w-md">
          <IoWarning />
          <AlertTitle>{m.region_error_title()}</AlertTitle>
          <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
        </Alert>
      </Frame>
    );
  }
  if (!state.ledger || !base) {
    return (
      <Frame year={year} now={now} first={first}>
        <Spinner className="m-auto size-6" />
      </Frame>
    );
  }
  // another year starts from its first card
  return <Cards key={year} ledger={state.ledger} base={base} year={year} now={now} first={first} />;
}

function Cards({
  ledger,
  base,
  year,
  now,
  first,
}: {
  ledger: Ledger;
  base: Instrument;
  year: number;
  now: number;
  first: Month | undefined;
}) {
  const today = useToday();
  const start = yearStart(year);
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    shiftMonth(start, -12),
    shiftMonth(start, 11),
    today,
  );
  const found = useMemo(
    () =>
      all &&
      yearWrapped({
        transactions: all,
        accounts: [...ledger.accountsById.values()],
        year,
        today,
        first,
        ctx,
      }),
    [all, ledger, year, today, first, ctx],
  );
  const worthHidden = useWorthHidden(found?.cards.find((card) => card.kind === "worth"));
  const wrapped =
    found && worthHidden
      ? { ...found, cards: found.cards.filter((card) => card.kind !== "worth") }
      : found;
  // the card on screen, and the one it came after, whose colour it opens over
  const [{ index, from }, setPlace] = useState({ index: 0, from: 0 });
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [paused, setPaused] = useState(still);
  // the cover, the findings, the summary
  const count = wrapped && wrapped.cards.length > 0 ? wrapped.cards.length + 2 : 0;
  const turn = (by: number) =>
    setPlace((place) => {
      const next = Math.min(Math.max(place.index + by, 0), Math.max(count - 1, 0));
      return next === place.index ? place : { index: next, from: place.index };
    });
  // on the way down: the dialog stops arrow keys on their way up
  useHotkey("ArrowRight", () => turn(1), { capture: true });
  useHotkey("ArrowLeft", () => turn(-1), { capture: true });
  useHotkey("Space", () => setPaused((value) => !value), { capture: true });

  const drag = useRef<{ x: number; y: number } | null>(null);

  if (!wrapped) {
    return (
      <Frame year={year} now={now} first={first}>
        <Spinner className="m-auto size-6" />
      </Frame>
    );
  }
  if (count === 0) {
    return (
      <Frame year={year} now={now} first={first}>
        <div className="m-auto flex flex-col gap-2 px-6 text-center">
          <DialogPrimitive.Title className="type-headline">
            {m.wrapped_empty_title({ year: String(year) })}
          </DialogPrimitive.Title>
          <p className="text-muted-foreground">{m.wrapped_empty_description()}</p>
        </div>
      </Frame>
    );
  }

  const card = wrapped.cards[index - 1];
  const last = index === count - 1;
  const posters = [POSTERS.cover, ...wrapped.cards.map(posterOf), POSTERS.summary];
  return (
    <Frame year={year} now={now} first={first} poster={posters[index]} over={posters[from]}>
      <div
        className="flex min-h-0 flex-1 touch-pan-y flex-col"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) {
            return;
          }
          if (isElement(event.target) && event.target.closest("button, a, input, label")) {
            return;
          }
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const start = drag.current;
          drag.current = null;
          if (!start) {
            return;
          }
          const [x, y] = [event.clientX - start.x, event.clientY - start.y];
          if (Math.abs(x) >= SWIPE_PX && Math.abs(x) > Math.abs(y)) {
            turn(x < 0 ? 1 : -1);
          } else if (Math.abs(x) < 8 && Math.abs(y) < 8 && !window.getSelection()?.toString()) {
            const { left, width } = event.currentTarget.getBoundingClientRect();
            turn(event.clientX - left < width / 3 ? -1 : 1);
          }
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
      >
        <div key={index} aria-live="polite" className="flex min-h-0 flex-1 flex-col">
          {index === 0 ? (
            <CoverCard year={year} />
          ) : card ? (
            <WrappedCardBody card={card} wrapped={wrapped} ledger={ledger} />
          ) : (
            <BoardCard wrapped={wrapped} ledger={ledger} />
          )}
        </div>
      </div>
      <div className="relative flex shrink-0 items-center justify-center gap-2 px-4 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <span className="sr-only">{m.wrapped_progress({ current: index + 1, total: count })}</span>
        <Pill aria-label={m.wrapped_previous()} disabled={index === 0} onClick={() => turn(-1)}>
          <IoChevronBack data-icon="inline-start" />
          {m.nav_back()}
        </Pill>
        {last ? (
          <Pill onClick={() => setPlace({ index: 0, from: index })}>
            <IoRefresh data-icon="inline-start" />
            {m.wrapped_replay()}
          </Pill>
        ) : (
          <Pill className="relative overflow-hidden" onClick={() => setPaused((value) => !value)}>
            {/* the card's time, filling up; the next card comes when it is full */}
            <span
              key={index}
              aria-hidden
              className={cn(
                "absolute inset-0 origin-left animate-poster-time bg-foreground/20",
                paused && "[animation-play-state:paused]",
              )}
              onAnimationEnd={() => turn(1)}
            />
            {paused ? <IoPlay data-icon="inline-start" /> : <IoPause data-icon="inline-start" />}
            <span className="relative">{paused ? m.wrapped_play() : m.wrapped_pause()}</span>
          </Pill>
        )}
        {!last && (
          <Pill aria-label={m.wrapped_next()} onClick={() => turn(1)}>
            {m.wrapped_forward()}
            <IoChevronForward data-icon="inline-end" />
          </Pill>
        )}
      </div>
    </Frame>
  );
}

function Pill({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button variant="secondary" size="sm" className={cn("rounded-full", className)} {...props} />
  );
}

/** The screen in a poster's colours: the year and the way out in its corner, the card under them. */
function Frame({
  year,
  now,
  first,
  poster,
  over = poster,
  children,
}: {
  year: number;
  now: number;
  first: Month | undefined;
  /** The card's colours; the app's own while there is no card. */
  poster?: Poster | undefined;
  /** Those of the card before, which this one opens over. */
  over?: Poster | undefined;
  children: React.ReactNode;
}) {
  const navigate = route.useNavigate();
  const go = (next: number) =>
    void navigate({ search: { year: next === now ? undefined : next }, replace: true });
  return (
    <div
      className="relative isolate flex min-h-0 flex-1 flex-col text-foreground"
      style={poster && posterStyle(poster)}
    >
      <div className="absolute inset-0 -z-20" style={{ background: over?.ground }} />
      <div
        key={poster?.ground}
        className="absolute inset-0 -z-10 animate-poster-open bg-background motion-reduce:animate-none"
      />
      <div className="z-10 flex shrink-0 items-center justify-between gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:absolute sm:top-6 sm:right-6 sm:p-0">
        <PeriodStepper
          label={m.calendar_year()}
          previous={{
            label: m.month_picker_previous_year(),
            disabled: first === undefined || year <= yearOf(first),
            onClick: () => go(year - 1),
          }}
          next={{
            label: m.month_picker_next_year(),
            disabled: year >= now,
            onClick: () => go(year + 1),
          }}
        >
          <span className="px-2 type-control font-medium tabular-nums">{year}</span>
        </PeriodStepper>
        <DialogPrimitive.Close
          render={<Button variant="quiet" size="icon" aria-label={m.close()} />}
        >
          <IoClose />
        </DialogPrimitive.Close>
      </div>
      {children}
    </div>
  );
}
