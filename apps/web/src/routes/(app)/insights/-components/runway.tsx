import { useSelector } from "@tanstack/react-store";
import { useId, useRef, useState } from "react";
import { IoChevronForward } from "react-icons/io5";

import { AmountInput } from "#/components/money/amount-input.tsx";
import { Keypad, typeKey } from "#/components/money/keypad.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { useRunway } from "@aqmoney/core/insights/use-insights.ts";
import { currencyFormat, projection } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import {
  amountInputText,
  decimalMark,
  evaluateAmount,
  formatMoney,
} from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { daysOfLiving, lengthOfDays } from "@aqmoney/core/lib/runway.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

type Props = NonNullable<ReturnType<typeof useRunway>> & { ledger: Ledger };

/** How long the money lasts with nothing coming in. A press opens what a month of it costs. */
export function Runway(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Card plain>
      <CardHeader>
        <CardTitle>{m.projection_runway()}</CardTitle>
      </CardHeader>
      <button
        type="button"
        className="flex flex-col gap-3 rounded-panel bg-card p-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:opacity-60"
        onClick={() => setOpen(true)}
      >
        <span className="flex items-center justify-between text-xl font-semibold">
          {lengthOfDays(props.days)}
          <IoChevronForward aria-hidden className="size-4 text-faint" />
        </span>
        <Bars days={props.days} />
        <Until days={props.days} living={props.living} ledger={props.ledger} />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom">
          <Cost {...props} onClose={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </Card>
  );
}

/** A bar for each month it lasts, and no more than still read as bars. */
const STEPS = { least: 6, most: 24 };

/** What is left at the start of each month, down to the last one. */
function Bars({ days }: { days: number }) {
  const steps = Math.min(Math.max(Math.round(days / 30), STEPS.least), STEPS.most);
  return (
    <span aria-hidden className="flex h-13 items-end gap-1">
      {Array.from({ length: steps }, (_, step) => (
        <span
          key={step}
          className="flex-1 rounded-sm bg-income"
          // the runtime values: what is left of it, and fainter with it
          style={{
            height: `${((steps - step) / steps) * 100}%`,
            opacity: 1 - (step / steps) * 0.7,
          }}
        />
      ))}
    </span>
  );
}

function Until({ days, living, ledger }: { days: number; living: Money; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const today = useToday();
  return (
    <span className="text-[0.9375rem]/5 text-muted-foreground">
      {m.projection_runway_until({
        date: formatShortDate(shiftDate(today, days), locale),
        amount: formatMoney(living, ledger.currencyOf(living.instrument), locale, { format }),
      })}
    </span>
  );
}

/** At the median cost of a month, or one the reader puts there, which stays in this browser (AGENTS.md, Privacy). */
function Cost({ held, median, living, ledger, onClose }: Props & { onClose: () => void }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const id = useId();
  const input = useRef<HTMLFormElement>(null);
  const touch = useMediaQuery("(pointer: coarse)");
  const [text, setText] = useState(() => amountInputText(living.units, locale));
  const typed = evaluateAmount(text);
  const cost = typed !== null && typed > 0 ? { ...median, units: typed } : null;
  // what is above stays while the amount is being typed anew
  const [last, setLast] = useState(living);
  if (cost && cost.units !== last.units) {
    setLast(cost);
  }
  const days = daysOfLiving(held, last);
  return (
    <form
      ref={input}
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        // with nothing typed back to the median, which goes on following the past year
        projection.set({
          ...projection.atom.get(),
          living: cost && cost.units !== median.units ? cost : null,
        });
        onClose();
      }}
    >
      <SheetHeader>
        <SheetTitle>{m.projection_runway()}</SheetTitle>
      </SheetHeader>
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto px-5 pb-3.5 text-center">
        <span className="type-typed [--chars:10]">{lengthOfDays(days)}</span>
        <Until days={days} living={last} ledger={ledger} />
        <Bars days={days} />
        <label htmlFor={id} className="pt-2 type-label font-normal text-muted-foreground">
          {m.projection_runway_cost()}
        </label>
        <AmountInput
          id={id}
          inputMode={touch ? "none" : "decimal"}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-center"
          onClick={() => setText(amountInputText(median.units, locale))}
        >
          {m.spending_median({
            amount: formatMoney(median, ledger.currencyOf(median.instrument), locale, { format }),
          })}
        </Button>
      </div>
      {touch && (
        <Keypad
          decimalMark={decimalMark(locale)}
          onKey={(key) => {
            const field = input.current?.querySelector("input");
            if (field) {
              typeKey(field, key);
            }
          }}
        />
      )}
      <div className="bg-(--keyboard) px-1.5 pt-1 pb-[max(--spacing(1.5),env(safe-area-inset-bottom))]">
        <Button type="submit" size="lg" className="w-full" disabled={!cost && text.trim() !== ""}>
          {m.editor_save()}
        </Button>
      </div>
    </form>
  );
}
