import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { yearsAndMonths } from "../-lib/view.ts";

/** A length of living: "8 months", "2 years 6 months". */
export function lengthText(length: number): string {
  const { years, months } = yearsAndMonths(length);
  return [
    ...(years > 0 ? [m.projection_years({ count: years })] : []),
    ...(months > 0 || years === 0 ? [m.projection_months({ count: months })] : []),
  ].join(" ");
}

/** The same from days, which are worth naming only when there is not even a month of them. */
export const lengthOfDays = (days: number): string =>
  days < 31 ? m.projection_days({ count: days }) : lengthText(Math.floor(days / (365.25 / 12)));
