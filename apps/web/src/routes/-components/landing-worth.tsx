import { useState } from "react";
import type { PointerEvent } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { money, negate, sumMoney } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { KZT, tenge } from "../-lib/landing-demo.ts";
import { silhouette, WIDTH } from "../-lib/landing-streams.ts";
import { ACCOUNTS, YEAR } from "../-lib/landing-year.ts";
import type { Day } from "../-lib/landing-year.ts";
import { Column, Words } from "./landing-parts.tsx";

// Every account's balance over a year of days (DESIGN.md, Landing), as Net worth's Balance history
// draws them: one under another, each as tall as its own largest balance.

const LAST = YEAR.length - 1;
const HEIGHT = 100;

const PATHS = ACCOUNTS.map((_, i) => {
  const balances = YEAR.map((day) => day.balances[i] ?? 0);
  const most = Math.max(...balances);
  return silhouette(
    balances.map((balance) => (balance / most) * HEIGHT),
    HEIGHT,
  );
});

/** What an account holds on a day; a loan is below zero. */
const balance = (day: Day, i: number) => {
  const held = money(day.balances[i] ?? 0, KZT);
  return ACCOUNTS[i]?.debt ? negate(held) : held;
};

export function LandingWorth() {
  const [at, setAt] = useState(LAST);
  const day = YEAR[at];
  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const along = (event.clientX - box.left) / box.width;
    setAt(Math.min(LAST, Math.max(0, Math.round(along * LAST))));
  };
  if (!day) {
    return null;
  }

  return (
    <div className="flex flex-col gap-10">
      <Column className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <Words title={m.landing_worth_title()} text={m.landing_worth_text()} />
        <div className="flex flex-col gap-1 lg:text-right">
          <span className="type-body text-muted-foreground">
            {m.block_net_worth()},{" "}
            {at === LAST
              ? m.overview_today().toLowerCase()
              : dateFormat(getLocale(), { day: "numeric", month: "long" }).format(day.date)}
          </span>
          <span className="type-headline tabular-nums">
            {tenge(
              sumMoney(
                KZT,
                ACCOUNTS.map((_, i) => balance(day, i)),
              ),
            )}
          </span>
        </div>
      </Column>
      {/* the names stand on the page's column, the balances run off the window's right edge */}
      <div className="flex pl-4 sm:pl-[max(--spacing(8),(100vw-(--spacing(300)))/2+--spacing(8))]">
        <ul className="flex w-32 shrink-0 flex-col gap-3 sm:w-60">
          {ACCOUNTS.map((account, i) => {
            const Icon = account.icon;
            return (
              <li key={account.color} className="flex h-16 items-center gap-3 sm:h-20">
                <IconChip color={account.color} className="text-brand-foreground max-sm:hidden">
                  <Icon />
                </IconChip>
                <span className="flex flex-col whitespace-nowrap">
                  <span className="type-label font-normal text-muted-foreground">
                    {account.name()}
                  </span>
                  <span className="type-title tabular-nums">{tenge(balance(day, i))}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <div
          aria-hidden
          className="relative flex min-w-0 flex-1 touch-pan-y flex-col gap-3"
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setAt(LAST)}
        >
          {ACCOUNTS.map((account, i) => (
            <svg
              key={account.color}
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              className="h-16 w-full sm:h-20"
            >
              <path d={PATHS[i]} fill={account.color} />
            </svg>
          ))}
          {at !== LAST && (
            <span
              className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
              style={{ left: `${(at / LAST) * 100}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
