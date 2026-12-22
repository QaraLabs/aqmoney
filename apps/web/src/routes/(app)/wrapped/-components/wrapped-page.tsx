import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { WarningIcon, XIcon } from "@phosphor-icons/react";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, useCanGoBack, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { useMemo, useRef, useState } from "react";

import { PeriodStepper } from "#/components/period-stepper.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { currentMonth, isoDate, shiftMonth, type Month } from "#/lib/month.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { m } from "#/shared/i18n/messages.js";

import { yearOf, yearStart, yearWrapped } from "../-lib/wrapped.ts";
import { CoverCard, SummaryCard, WrappedCardBody } from "./wrapped-cards.tsx";

// Year Wrapped (DESIGN.md, Year Wrapped): full-screen cards over the app, one finding each. It is a
// dialog, so the screen behind is out of reach and Esc leaves; while it is open the app's own
// shortcuts are off and the arrows turn the cards.

const route = getRouteApi("/(app)/wrapped/");

/** A drag this far sideways turns the card. */
const SWIPE_PX = 48;

export function WrappedPage() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const popup = useRef<HTMLDivElement>(null);
  const leave = () =>
    canGoBack ? router.history.back() : void router.navigate({ to: "/trends", replace: true });
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && leave()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          ref={popup}
          // focus rests on the cards, not on the first control in the bar
          initialFocus={popup}
          data-slot="wrapped"
          className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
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
  const now = yearOf(currentMonth(state.ledger?.user.monthStartDay));
  const year = Math.min(asked ?? now, now);
  const base = state.ledger?.instruments.get(state.ledger.currency);

  if (state.status === "error") {
    return (
      <Frame year={year} now={now} first={first}>
        <Alert variant="destructive" className="m-auto max-w-md">
          <WarningIcon />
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
  const today = isoDate(new Date());
  const start = yearStart(year);
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    shiftMonth(start, -12),
    shiftMonth(start, 11),
    today,
  );
  const wrapped = useMemo(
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
  const [index, setIndex] = useState(0);
  // the cover, the findings, the summary
  const count = wrapped && wrapped.cards.length > 0 ? wrapped.cards.length + 2 : 0;
  const turn = (by: number) =>
    setIndex((i) => Math.min(Math.max(i + by, 0), Math.max(count - 1, 0)));
  // on the way down: the dialog stops arrow keys on their way up
  useHotkey("ArrowRight", () => turn(1), { capture: true });
  useHotkey("ArrowLeft", () => turn(-1), { capture: true });

  // A drag ends in a click on the turn button under it, which must not turn the card again.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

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
  return (
    <Frame year={year} now={now} first={first} progress={{ index, count }}>
      <div
        className="flex min-h-0 flex-1 touch-pan-y"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY };
          swiped.current = false;
        }}
        onPointerUp={(event) => {
          const from = drag.current;
          drag.current = null;
          if (!from) return;
          const [x, y] = [event.clientX - from.x, event.clientY - from.y];
          if (Math.abs(x) < SWIPE_PX || Math.abs(x) < Math.abs(y)) return;
          swiped.current = true;
          turn(x < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (drag.current = null)}
        onClickCapture={(event) => {
          if (!swiped.current) return;
          swiped.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {/* A tap turns the card: the first third goes back, the rest on. They lie under the bar
            and the card, whose own controls take their presses first. */}
        <button
          type="button"
          aria-label={m.wrapped_previous()}
          disabled={index === 0}
          className="absolute inset-y-0 left-0 w-1/3 outline-offset-[-4px]"
          onClick={() => turn(-1)}
        />
        <button
          type="button"
          aria-label={m.wrapped_next()}
          disabled={index === count - 1}
          className="absolute inset-y-0 right-0 w-2/3 outline-offset-[-4px]"
          onClick={() => turn(1)}
        />
        <div
          key={index}
          aria-live="polite"
          className="pointer-events-none flex min-h-0 flex-1 flex-col"
        >
          {index === 0 ? (
            <CoverCard year={year} />
          ) : card ? (
            <WrappedCardBody card={card} wrapped={wrapped} ledger={ledger} />
          ) : (
            <SummaryCard wrapped={wrapped} ledger={ledger} />
          )}
        </div>
      </div>
    </Frame>
  );
}

/** The top of every card: where in the sequence it is, the year, and the way out. */
function Frame({
  year,
  now,
  first,
  progress,
  children,
}: {
  year: number;
  now: number;
  first: Month | undefined;
  progress?: { index: number; count: number };
  children: React.ReactNode;
}) {
  const navigate = route.useNavigate();
  const go = (next: number) =>
    void navigate({ search: { year: next === now ? undefined : next }, replace: true });
  return (
    <>
      <div className="relative z-10 flex shrink-0 flex-col gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex h-1 gap-1">
          {progress &&
            Array.from({ length: progress.count }, (_, i) => (
              <span
                key={i}
                aria-hidden
                className={cn(
                  "flex-1 rounded-full transition-colors",
                  i <= progress.index ? "bg-foreground" : "bg-selected",
                )}
              />
            ))}
        </div>
        <div className="flex items-center justify-between gap-2">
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
          {progress && (
            <span className="sr-only">
              {m.wrapped_progress({ current: progress.index + 1, total: progress.count })}
            </span>
          )}
          <DialogPrimitive.Close
            render={<Button variant="quiet" size="icon" aria-label={m.close()} />}
          >
            <XIcon />
          </DialogPrimitive.Close>
        </div>
      </div>
      {children}
    </>
  );
}
