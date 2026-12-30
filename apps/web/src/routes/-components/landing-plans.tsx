import { cn } from "cn";
import { useState } from "react";
import { IoBarbell, IoCloud, IoFlash, IoPhonePortrait, IoWifi } from "react-icons/io5";
import type { IconType } from "react-icons";

import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { HEALTH, HOME, LEISURE, SHOPPING, tenge } from "../-lib/landing-demo.ts";
import type { Category } from "../-lib/landing-demo.ts";
import { KZT } from "../-lib/landing-demo.ts";
import { Column, Words } from "./landing-parts.tsx";

// The Schedule's month (DESIGN.md, Landing): each planned payment is its category's disc on its day.
// Pressing one says what it is.

interface Plan {
  readonly day: number;
  readonly name: () => string;
  readonly icon: IconType;
  readonly category: Category;
  readonly amount: number;
  readonly missed?: boolean;
}

/** The month's day the page's figures are taken on, and how many days the month has. */
export const TODAY = 18;
export const DAYS = 31;

const MISSED: Plan = {
  day: 12,
  name: m.landing_plan_mobile,
  icon: IoPhonePortrait,
  category: SHOPPING,
  amount: 4990,
  missed: true,
};
export const AHEAD: ReadonlyArray<Plan> = [
  { day: 19, name: () => "iCloud+", icon: IoCloud, category: LEISURE, amount: 4500 },
  { day: 22, name: m.landing_plan_sport, icon: IoBarbell, category: HEALTH, amount: 25_000 },
  { day: 23, name: m.landing_plan_utilities, icon: IoFlash, category: HOME, amount: 23_456 },
  { day: 20, name: m.landing_plan_internet, icon: IoWifi, category: HOME, amount: 12_354 },
];
const PLANS = [MISSED, ...AHEAD];

/** "25 December". The page has no year. */
export const dayOfMonth = (day: number) =>
  dateFormat(getLocale(), { day: "numeric", month: "long" }).format(new Date(2026, 11, day));

export function LandingPlans() {
  const [picked, setPicked] = useState(MISSED);
  return (
    <Column className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
      <div className="flex flex-col gap-8">
        <Words title={m.landing_plans_title()} text={m.landing_plans_text()} />
        <div aria-live="polite" className="flex flex-col gap-1">
          <span className="type-title">{picked.name()}</span>
          <span className="type-headline tabular-nums">{tenge(money(picked.amount, KZT))}</span>
          <span
            className={cn("type-body", picked.missed ? "text-caution" : "text-muted-foreground")}
          >
            {picked.missed && `${m.tx_planned_missed()}, `}
            {dayOfMonth(picked.day)}
          </span>
        </div>
      </div>
      <ol className="grid max-w-140 grid-cols-7 gap-y-1 lg:justify-self-end lg:gap-x-3 lg:gap-y-2">
        {Array.from({ length: DAYS }, (_, i) => {
          const day = i + 1;
          const plan = PLANS.find((of) => of.day === day);
          return (
            <li
              key={day}
              className={cn(
                "flex size-12 items-center justify-center justify-self-center type-title tabular-nums sm:size-15",
                day < TODAY && "text-muted-foreground",
              )}
            >
              {plan ? <Day plan={plan} picked={plan === picked} onPick={setPicked} /> : day}
            </li>
          );
        })}
      </ol>
    </Column>
  );
}

function Day({
  plan,
  picked,
  onPick,
}: {
  plan: Plan;
  picked: boolean;
  onPick: (plan: Plan) => void;
}) {
  const Icon = plan.icon;
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={`${plan.name()}, ${dayOfMonth(plan.day)}`}
      onClick={() => onPick(plan)}
      className="flex size-full cursor-pointer items-center justify-center rounded-full bg-(--disc) text-surface transition-transform outline-none hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:scale-120 motion-reduce:transition-none"
      style={discColor(plan.category.color)}
    >
      <Icon className="size-5 sm:size-6" />
    </button>
  );
}

const discColor = (color: string): React.CSSProperties & { "--disc": string } => ({
  "--disc": color,
});
