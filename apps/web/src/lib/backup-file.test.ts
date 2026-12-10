import { describe, expect, it } from "vite-plus/test";

import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";

import { backupJson } from "./export-files.ts";
import { readBackup } from "./backup-file.ts";

const d = demoDiff(new Date(2026, 10, 18));

describe("readBackup", () => {
  it("reads what Export writes and counts it", () => {
    const text = backupJson((name) => d[name] ?? [], new Date());
    const preview = readBackup(text);
    expect(preview).toMatchObject({
      accounts: d.account?.length,
      categories: d.tag?.length,
      payees: d.merchant?.length,
      transactions: d.transaction?.length,
    });
    expect(preview?.file.entities["transaction"]).toHaveLength(d.transaction?.length ?? -1);
  });

  it("refuses a file that is not a backup, or one of another version", () => {
    expect(readBackup("not json")).toBeUndefined();
    expect(readBackup("[]")).toBeUndefined();
    expect(
      readBackup(JSON.stringify({ format: "other", version: 1, entities: {} })),
    ).toBeUndefined();
    expect(
      readBackup(JSON.stringify({ format: "aqmoney-backup", version: 2, entities: {} })),
    ).toBeUndefined();
    expect(
      readBackup(JSON.stringify({ format: "aqmoney-backup", version: 1, entities: { tag: 3 } })),
    ).toBeUndefined();
  });

  it("counts an entity the file leaves out as none", () => {
    const preview = readBackup(
      JSON.stringify({ format: "aqmoney-backup", version: 1, entities: { account: [{}] } }),
    );
    expect(preview).toMatchObject({ accounts: 1, categories: 0, payees: 0, transactions: 0 });
  });
});
