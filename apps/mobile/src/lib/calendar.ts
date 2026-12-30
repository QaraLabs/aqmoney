import { dayNumber, eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { shiftMonth } from "@aqmoney/core/lib/month.ts";

/** The days of a calendar month in weeks from Monday, as the web's calendar has them; null outside the month. */
export function monthWeeks(month: Month): Array<Array<string | null>> {
  const first = `${month}-01`;
  const days = eachDay(first, shiftDate(`${shiftMonth(month, 1)}-01`, -1));
  // 5 January 1970 was a Monday
  const before = (((dayNumber(first) - dayNumber("1970-01-05")) % 7) + 7) % 7;
  const cells = [...Array.from({ length: before }, () => null), ...days];
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_day, i) => cells[week * 7 + i] ?? null),
  );
}
