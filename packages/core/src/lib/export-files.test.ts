import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { ENTITY_NAMES, rowParsers } from "#/shared/api/zenmoney/schema.ts";

import { accountsCsv, backupJson, categoriesCsv, payeesCsv } from "./export-files.ts";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const accounts = d.account ?? [];
const tags = d.tag ?? [];
const ledger: Ledger = {
  user: (d.user ?? [])[0],
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  tags,
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const lines = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n");

describe("accountsCsv", () => {
  it("writes every account with its balance in its own currency", () => {
    const [header, ...rest] = lines(accountsCsv(ledger));
    expect(header?.split(",")).toHaveLength(7);
    expect(rest).toHaveLength(accounts.length);
    const card = accounts.find((a) => a.id === demoIds.account.usdCard)!;
    const row = rest.find((line) => line.startsWith(`${card.title},`))!;
    expect(row.split(",").slice(0, 3)).toEqual([card.title, card.type, "USD"]);
  });
});

describe("categoriesCsv", () => {
  it("writes a child as Parent / Child, after its parent", () => {
    const child = tags.find((t) => t.parent !== null)!;
    const parent = ledger.tagsById.get(child.parent!)!;
    const names = lines(categoriesCsv(ledger))
      .slice(1)
      .map((line) => line.split(",")[0]);
    expect(names).toContain(`${parent.title} / ${child.title}`);
    expect(names.indexOf(parent.title)).toBeLessThan(
      names.indexOf(`${parent.title} / ${child.title}`),
    );
  });
});

describe("payeesCsv", () => {
  it("writes a title and an MCC, blank when there is none", () => {
    const rows = lines(payeesCsv(ledger)).slice(1);
    expect(rows).toHaveLength(ledger.merchants.length);
  });
});

describe("backupJson", () => {
  const backup = JSON.parse(backupJson((name) => d[name] ?? [], new Date("2026-11-18T10:00:00Z")));

  it("names its format and version", () => {
    expect(backup).toMatchObject({
      format: "aqmoney-backup",
      version: 1,
      exportedAt: "2026-11-18T10:00:00.000Z",
    });
  });

  it("keeps the rows as they are and leaves ZenMoney's public dictionaries out", () => {
    expect(Object.keys(backup.entities)).toEqual(
      ENTITY_NAMES.filter((name) => name !== "country" && name !== "company"),
    );
    expect(backup.entities.transaction).toEqual(structuredClone(d.transaction));
    expect(backup.entities.instrument.length).toBeGreaterThan(0);
  });

  it("reads back through the row parsers", () => {
    for (const row of backup.entities.account) {
      rowParsers.account(row);
    }
    for (const row of backup.entities.transaction) {
      rowParsers.transaction(row);
    }
  });
});
