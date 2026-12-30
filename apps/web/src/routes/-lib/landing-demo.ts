import { IoBagHandle, IoBus, IoFastFood, IoFilm, IoHome, IoMedkit } from "react-icons/io5";
import type { IconType } from "react-icons";

import { formatMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

// What the landing page's pictures share (DESIGN.md, Landing): the currency and the categories. The
// shops and sums in them are invented, as the demo's are; every total is theirs added up.

export const KZT = 10_543;
const CURRENCY = { shortTitle: "KZT" };
export const tenge = (value: Money) => formatMoney(value, CURRENCY, getLocale());

export interface Category {
  readonly name: () => string;
  readonly icon: IconType;
  readonly color: string;
}

export const HOME: Category = {
  name: m.landing_category_home,
  icon: IoHome,
  color: "var(--category-8)",
};
export const SHOPPING: Category = {
  name: m.landing_category_shopping,
  icon: IoBagHandle,
  color: "var(--category-2)",
};
export const FOOD: Category = {
  name: m.landing_category_food,
  icon: IoFastFood,
  color: "var(--category-3)",
};
export const TRANSPORT: Category = {
  name: m.landing_category_transport,
  icon: IoBus,
  color: "var(--category-5)",
};
export const HEALTH: Category = {
  name: m.landing_category_health,
  icon: IoMedkit,
  color: "var(--category-7)",
};
export const LEISURE: Category = {
  name: m.landing_category_leisure,
  icon: IoFilm,
  color: "var(--category-6)",
};
/** Flights. They are transport too, but have a colour of their own to be found by. */
export const TRAVEL: Category = { ...TRANSPORT, color: "var(--category-4)" };
