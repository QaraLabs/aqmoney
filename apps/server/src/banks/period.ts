// The period a sync asks a bank for.

const calendar = (year: number, month: number, day: number): Date | undefined => {
  const date = new Date(year, month - 1, day);
  date.setFullYear(year); // years below 100 are not 1900 + year
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : undefined;
};

/**
 * The `startDate` of a connection's settings, in the forms the settings form of ZenMoney's apps
 * produces: an ISO timestamp, YYYY-MM-DD, or DD.MM.YYYY (the last two are local days).
 */
export const parseStartDate = (text: string): Date | undefined => {
  const value = text.trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const time = new Date(value);
    return Number.isNaN(time.getTime()) ? undefined : time;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso !== null) {
    return calendar(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (dotted !== null) {
    return calendar(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]));
  }
  return undefined;
};

/**
 * Where a sync starts, as ZenPlugins' scrape adapter has it: the `startDate` setting on the
 * first run, later the midnight fourteen days before the last successful sync, never before
 * `startDate` and never in the future. Ours: a `startDate` that is missing or unreadable reads
 * as a year ago.
 */
export const fromDate = (startDate: string, lastSync: number | null, now: Date): Date => {
  const yearAgo = new Date(now);
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const start = parseStartDate(startDate) ?? yearAgo;
  let from = start;
  if (lastSync !== null) {
    const last = new Date(lastSync * 1000);
    const earlier = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 14);
    if (earlier.getTime() > start.getTime()) {
      from = earlier;
    }
  }
  return from.getTime() > now.getTime() ? now : from;
};
