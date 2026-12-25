import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import { toUnits } from "#/lib/money.ts";

import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { FRAME_HOSTS, parseReceipt, receiptFrameUrl, sameReceipt, sameRegister } from "./receipt";

describe("receipt QR", () => {
  it("reads a Kazakh operator link", () => {
    const code =
      "https://consumer.wofd.kz/?i=1467537925976&f=620504504203&s=4240.00&t=20261103T200341";
    expect(parseReceipt(code)).toEqual({
      code,
      total: toUnits(4240),
      date: "2026-11-03",
      time: "20:03",
      register: "620504504203",
      url: code,
    });
  });

  it("reads a Russian query string, which has no page", () => {
    expect(
      parseReceipt(" t=20240101T1205&s=1234.56&fn=7380440700000000&i=123&fp=456&n=1 "),
    ).toMatchObject({
      total: toUnits(1234.56),
      date: "2024-01-01",
      time: "12:05",
      register: "7380440700000000",
      url: null,
    });
  });

  it("refuses a QR that is not a receipt", () => {
    expect(parseReceipt("https://example.com/menu")).toBeNull();
    expect(parseReceipt("hello")).toBeNull();
  });

  it("finds the latest payee of the same cash register", () => {
    const qr = (register: string, i: number) =>
      `https://consumer.wofd.kz/?i=${i}&f=${register}&s=100.00&t=20261103T200341`;
    const row = (id: string, date: string, rest: Partial<Transaction>) =>
      ({
        id,
        date,
        created: 1,
        deleted: false,
        payee: null,
        merchant: null,
        ...rest,
      }) as Transaction;
    const history = [
      row("old", "2026-10-01", { qrCode: qr("111", 1), merchant: "aboba" }),
      row("named", "2026-11-01", { qrCode: qr("111", 2), merchant: "small" }),
      row("no payee", "2026-11-02", { qrCode: qr("111", 3) }),
      row("deleted", "2026-11-03", { qrCode: qr("111", 4), merchant: "x", deleted: true }),
      row("other", "2026-11-04", { qrCode: qr("222", 5), merchant: "magnum" }),
      row("no receipt", "2026-11-05", { qrCode: null, merchant: "magnum" }),
    ];
    const find = (register: string) => sameRegister(parseReceipt(qr(register, 9))!, history)?.id;
    expect(find("111")).toBe("named");
    expect(find("333")).toBeUndefined();
  });

  it("finds every live transaction that shares one receipt, largest first", () => {
    const code = "https://ofd1.kz/t?i=1&f=2&s=11077.0&t=20261225T194222";
    const row = (id: string, outcome: number, rest: Partial<Transaction> = {}) =>
      ({
        id,
        outcome,
        income: 0,
        created: 1,
        deleted: false,
        qrCode: code,
        ...rest,
      }) as Transaction;
    const history = [
      row("snacks", 835, { created: 2 }),
      row("groceries", 6418, { created: 1, qrCode: ` ${code} ` }),
      row("deleted", 9999, { deleted: true }),
      row("other", 5000, { qrCode: "https://ofd1.kz/t?i=9&f=2&s=5000.0&t=20261225T194222" }),
      row("cats", 3299, { created: 2 }),
      row("drinks", 525, { created: 3 }),
    ];
    expect(sameReceipt(code, history).map((t) => t.id)).toEqual([
      "groceries",
      "cats",
      "snacks",
      "drinks",
    ]);
    expect(sameReceipt("", history)).toEqual([]);
  });

  it("frames only the operators that allow it, over https", () => {
    const frame = (code: string) => {
      const receipt = parseReceipt(code);
      return receipt && receiptFrameUrl(receipt);
    };
    const query = "?i=1&f=2&s=4240.00&t=20261103T200341";
    expect(frame(`http://consumer.oofd.kz/${query}`)).toBe(`https://consumer.oofd.kz/${query}`);
    expect(frame(`https://ofd1.kz/t/${query}`)).toBeNull();
    expect(frame("t=20240101T1205&s=1234.56&fn=1&i=1&fp=4&n=1")).toBeNull();
  });

  it.each(["public/_headers", "src/server.ts"])("%s lets the app frame them", (file) => {
    const policy = readFileSync(file, "utf8");
    const sources = FRAME_HOSTS.map((host) => `https://${host}`).join(" ");
    expect(policy).toContain(`frame-src ${sources};`);
  });
});
