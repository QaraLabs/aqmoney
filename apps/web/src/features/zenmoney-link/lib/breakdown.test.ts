import { describe, expect, it } from "vite-plus/test";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { breakdown } from "./breakdown.ts";

const none = {
  account: 0,
  tag: 0,
  merchant: 0,
  reminder: 0,
  reminderMarker: 0,
  transaction: 0,
  deletion: 0,
};

describe("sync breakdown", () => {
  it("totals what goes each way and lists only the kinds that have something", () => {
    const result = breakdown({
      dryRun: true,
      pulled: { ...none, transaction: 4, tag: 1 },
      pushed: { ...none, transaction: 2, reminder: 1, reminderMarker: 2, deletion: 1 },
      skipped: 3,
    });
    expect(result).toMatchObject({ sent: 6, received: 5, skipped: 3, inStep: false });
    expect(result.rows).toEqual([
      { label: m.zsync_kind_transaction(), toZenMoney: 2, fromZenMoney: 4 },
      { label: m.categories_title(), toZenMoney: 0, fromZenMoney: 1 },
      // reminders and their planned operations are one line
      { label: m.zsync_kind_planned(), toZenMoney: 3, fromZenMoney: 0 },
      { label: m.zsync_kind_deletion(), toZenMoney: 1, fromZenMoney: 0 },
    ]);
  });

  it("is in step when nothing goes either way, even if something was skipped", () => {
    const result = breakdown({ dryRun: true, pulled: none, pushed: none, skipped: 2 });
    expect(result).toMatchObject({ inStep: true, rows: [], skipped: 2 });
  });
});
