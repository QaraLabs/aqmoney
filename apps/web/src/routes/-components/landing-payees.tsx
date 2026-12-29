import {
  IoAirplane,
  IoBarbell,
  IoBed,
  IoCafe,
  IoCar,
  IoCart,
  IoCloud,
  IoFastFood,
  IoFilm,
  IoFlash,
  IoGift,
  IoMedkit,
  IoTv,
} from "react-icons/io5";
import type { IconType } from "react-icons";

import { fromUnits, money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  FOOD,
  HEALTH,
  HOME,
  KZT,
  LEISURE,
  SHOPPING,
  tenge,
  TRANSPORT,
  TRAVEL,
} from "../-lib/landing-demo.ts";
import type { Category } from "../-lib/landing-demo.ts";
import { Column, Words } from "./landing-parts.tsx";

// A year of payees (DESIGN.md, Landing), each a disc of its category with the area of its sum.

interface Payee {
  readonly name: string | (() => string);
  readonly icon: IconType;
  readonly category: Category;
  readonly amount: number;
  /** The disc's middle in the picture, packed by hand around the largest. */
  readonly x: number;
  readonly y: number;
}

const PAYEES: ReadonlyArray<Payee> = [
  { name: m.landing_rent, icon: IoBed, category: HOME, amount: 1_980_000, x: -10, y: 0 },
  { name: "Kaspi Shop", icon: IoGift, category: SHOPPING, amount: 712_293, x: 176, y: 30 },
  { name: "Magnum", icon: IoCart, category: FOOD, amount: 589_234, x: 141, y: -102 },
  { name: "Helios", icon: IoCar, category: TRANSPORT, amount: 315_889, x: 101, y: 123 },
  { name: "Invictus", icon: IoBarbell, category: HEALTH, amount: 300_000, x: 247, y: -65 },
  { name: "Alseco", icon: IoFlash, category: HOME, amount: 253_281, x: 190, y: 144 },
  { name: "Aviata", icon: IoAirplane, category: TRAVEL, amount: 186_400, x: 48, y: -144 },
  { name: "Technodom", icon: IoTv, category: SHOPPING, amount: 160_000, x: 22, y: 149 },
  { name: "Green Bazaar", icon: IoCart, category: FOOD, amount: 130_000, x: -44, y: 145 },
  { name: "Kinopark", icon: IoFilm, category: LEISURE, amount: 110_000, x: -98, y: 117 },
  { name: "Europharma", icon: IoMedkit, category: HEALTH, amount: 90_000, x: -133, y: 74 },
  { name: "Wolt", icon: IoFastFood, category: FOOD, amount: 70_000, x: -149, y: 26 },
  { name: "Yandex Go", icon: IoCar, category: TRANSPORT, amount: 60_000, x: -148, y: -20 },
  { name: "iCloud+", icon: IoCloud, category: LEISURE, amount: 50_000, x: -134, y: -60 },
  { name: "Coffee Boom", icon: IoCafe, category: FOOD, amount: 96_186, x: 227, y: -136 },
];

const BOX = { x: -176, y: -182, width: 474, height: 372 };
/** A disc's area is its amount: this is its radius for one tenge. */
const RADIUS = 0.082;
const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

export function LandingPayees() {
  return (
    <Column className="grid items-center gap-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
      <Words title={m.landing_payees_title()} text={m.landing_payees_text()} />
      <ul className="@container relative aspect-474/372 w-full">
        {PAYEES.map((payee) => (
          <Disc key={payee.amount} payee={payee} />
        ))}
      </ul>
    </Column>
  );
}

function Disc({ payee }: { payee: Payee }) {
  const Icon = payee.icon;
  const name = typeof payee.name === "string" ? payee.name : payee.name();
  const amount = tenge(money(payee.amount, KZT));
  const radius = RADIUS * Math.sqrt(fromUnits(money(payee.amount, KZT).units));
  const box: React.CSSProperties & { "--disc": string } = {
    left: percent(payee.x - radius - BOX.x, BOX.width),
    top: percent(payee.y - radius - BOX.y, BOX.height),
    width: percent(radius * 2, BOX.width),
    "--disc": payee.category.color,
  };
  // the words stand in a disc that has the room
  return (
    <li
      className="absolute flex aspect-square flex-col items-center justify-center rounded-full bg-(--disc) text-center text-surface"
      style={box}
    >
      <Icon className={radius > 40 ? "mb-1 size-[4cqw]" : "size-[38%]"} aria-hidden />
      {radius > 40 ? (
        <>
          <span className="type-label max-sm:text-[11px]/4 sm:type-title">{name}</span>
          <span className={radius > 60 ? "type-label font-normal tabular-nums" : "sr-only"}>
            {amount}
          </span>
        </>
      ) : (
        <span className="sr-only">
          {name}, {amount}
        </span>
      )}
    </li>
  );
}
