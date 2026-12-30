import type { SyncCounts, ZenMoneySyncReport } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export interface BreakdownRow {
  readonly label: string;
  readonly toZenMoney: number;
  readonly fromZenMoney: number;
}

const total = (counts: SyncCounts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

/** What a sync run does, in the words the dialog shows: the totals and a row per kind that has anything. */
export function breakdown({ pushed, pulled, skipped }: ZenMoneySyncReport) {
  const kinds = [
    [m.zsync_kind_transaction(), (c: SyncCounts) => c.transaction],
    [m.zsync_kind_account(), (c: SyncCounts) => c.account],
    [m.categories_title(), (c: SyncCounts) => c.tag],
    [m.payees_title(), (c: SyncCounts) => c.merchant],
    [m.zsync_kind_planned(), (c: SyncCounts) => c.reminder + c.reminderMarker],
    [m.zsync_kind_deletion(), (c: SyncCounts) => c.deletion],
  ] as const;
  const rows = kinds.flatMap(([label, pick]): BreakdownRow | [] => {
    const row = { label, toZenMoney: pick(pushed), fromZenMoney: pick(pulled) };
    return row.toZenMoney + row.fromZenMoney > 0 ? row : [];
  });
  const sent = total(pushed);
  const received = total(pulled);
  return { rows, sent, received, skipped, inStep: sent + received === 0 };
}
