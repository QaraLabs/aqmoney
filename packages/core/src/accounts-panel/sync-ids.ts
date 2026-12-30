/**
 * The last four digits of an account's cards and numbers, as typed: ZenMoney's `syncID`, which a bank
 * sync finds the account by. Undefined for anything that is not four digits each.
 */
export function parseSyncIds(text: string): Array<string> | undefined {
  const ids = text.split(/[\s,;]+/).filter(Boolean);
  return ids.every((id) => /^\d{4}$/.test(id)) ? [...new Set(ids)] : undefined;
}
