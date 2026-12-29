/** The year featured in navigation, based on the reader's local calendar. */
export function wrappedSeasonYear(today: Date): number | undefined {
  const month = today.getMonth();
  const day = today.getDate();
  const year = today.getFullYear();
  if (month === 11 && day >= 21) {
    return year;
  }
  if (month === 0 && day <= 14) {
    return year - 1;
  }
  return undefined;
}
