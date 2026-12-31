import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { z } from "zod/mini";

import { paymentPayload } from "./payments.ts";

// Runs shortcuts/Payment.swift itself, so only where there is a Swift compiler.

const alerts: ReadonlyArray<{
  body: string;
  title?: string;
  app?: string;
  expected: readonly [string, string, string, string, string, string] | null;
}> = [
  {
    body: "Покупка 3 490 ₸. MAGNUM. Карта *1234.",
    app: "Forte",
    expected: ["expense", "3 490", "₸", "MAGNUM", "Forte", "1234"],
  },
  {
    body: "Kaspi Gold\nПокупка: 12 500,50 ₸\nMAGNUM CASH&CARRY\nДоступно: 90 000 ₸",
    app: "Kaspi.kz",
    expected: ["expense", "12 500,50", "₸", "MAGNUM CASH&CARRY", "Kaspi Gold · Kaspi.kz", ""],
  },
  {
    title: "Покупка: 1 850 ₸",
    body: "STARBUCKS. Доступно: 45 000 ₸",
    app: "Kaspi.kz",
    // title holds an amount, so it must not be copied into card
    expected: ["expense", "1 850", "₸", "STARBUCKS", "Kaspi.kz", ""],
  },
  {
    title: "Freedom Bank",
    body: "Оплата 2 500 ₸ в Кофейня. Карта •••• 4444",
    app: "Freedom SuperApp",
    expected: ["expense", "2 500", "₸", "Кофейня", "Freedom Bank · Freedom SuperApp", "4444"],
  },
  {
    body: "Halyk: Purchase 5,000.00 KZT STARBUCKS card *1234",
    expected: ["expense", "5,000.00", "KZT", "STARBUCKS", "Halyk", "1234"],
  },
  {
    body: "Purchase $5.50 at STARBUCKS",
    app: "Freedom",
    expected: ["expense", "5.50", "$", "STARBUCKS", "Freedom", ""],
  },
  {
    body: "Оплата по QR-коду 700 тг, Кофейня",
    expected: ["expense", "700", "ТГ", "Кофейня", "", ""],
  },
  {
    body: "Подписка 2 990 ₸ APPLE.COM/BILL",
    expected: ["expense", "2 990", "₸", "APPLE.COM/BILL", "", ""],
  },
  {
    body: "Возврат 3 490 ₸. MAGNUM",
    expected: ["refund", "3 490", "₸", "MAGNUM", "", ""],
  },
  {
    body: "Перевод 10 000 ₸. Асель К.",
    expected: ["transfer", "10 000", "₸", "Асель К", "", ""],
  },
  // a full card number is neither payee nor card label
  {
    body: "Покупка 100 ₸. Карта 1234567812345678",
    expected: ["expense", "100", "₸", "", "", ""],
  },
  { body: "Код подтверждения 1234. Покупка 3 490 ₸", expected: null },
  { title: "Код подтверждения 1234", body: "Покупка 3 490 ₸", expected: null },
  { body: "Покупка 3 490 ₸ отклонена", expected: null },
  { body: "Покупка 3 490 ₸: недостаточно средств", expected: null },
  { body: "Purchase 3,490 KZT declined", expected: null },
  { body: "Начислен кэшбэк 300 ₸", expected: null },
  { body: "Скидка 50% на первую покупку", expected: null },
];

const wallet: ReadonlyArray<{
  amount: string;
  card: string;
  expected: readonly [string, string, string, string];
}> = [
  { amount: "1 850,00 ₸", card: "Kaspi Gold", expected: ["1 850,00", "₸", "Kaspi Gold", ""] },
  { amount: "KZT 1,850.00", card: "#bccpay", expected: ["1,850.00", "KZT", "#bccpay", ""] },
  {
    amount: "US$5.50",
    card: "Freedom Deposit Card 4444",
    expected: ["5.50", "US$", "Freedom Deposit Card 4444", "4444"],
  },
  { amount: "$5.50", card: "Blue •••• 3333", expected: ["5.50", "$", "Blue •••• 3333", "3333"] },
  { amount: "1850", card: "Card 123456789012", expected: ["1850", "KZT", "Card", ""] },
  { amount: "about 5", card: "Blue", expected: ["", "KZT", "Blue", ""] },
];

describe("bundled shortcut templates", () => {
  it("ships signed Apple Pay and bank notification templates", () => {
    for (const file of ["AqMoneyApplePay.shortcut", "AqMoneyBankNotifications.shortcut"]) {
      const full = path.join(import.meta.dirname, "../../shortcuts/templates", file);
      expect(existsSync(full)).toBe(true);
      expect(statSync(full).size).toBeGreaterThan(1000);
    }
  });
});

describe.skipIf(process.platform !== "darwin")("Payment.swift", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "payment-"));
  afterAll(() => rmSync(dir, { recursive: true }));

  const run = (
    mode: "bank" | "wallet",
    items: ReadonlyArray<
      { body: string; title?: string; app?: string } | { amount: string; card: string }
    >,
  ) => {
    const main = path.join(dir, "main.swift");
    const body =
      mode === "bank"
        ? `let payment = Payment.bank(item["body"], title: item["title"], app: item["app"])`
        : `let payment: Payment? = Payment.wallet(item["amount"], merchant: "Shop", currency: "KZT", card: item["card"])`;
    writeFileSync(
      main,
      `import Foundation
      let data = FileHandle.standardInput.readDataToEndOfFile()
      let items = try JSONDecoder().decode([[String: String]].self, from: data)
      for item in items {
        ${body}
        print(String(decoding: try JSONEncoder().encode(payment), as: UTF8.self))
      }`,
    );
    const out = path.join(dir, `runner-${mode}`);
    const parser = path.join(import.meta.dirname, "../../shortcuts/Payment.swift");
    execFileSync("swiftc", [parser, main, "-o", out]);
    const lines = execFileSync(out, { input: JSON.stringify(items), encoding: "utf8" })
      .trim()
      .split("\n");
    return lines.map((line) => z.nullable(paymentPayload).parse(JSON.parse(line)));
  };

  it(
    "reads a bank's alert about a payment, extracts safe card hints, and ignores the rest",
    { timeout: 60_000 },
    () => {
      const read = run(
        "bank",
        alerts.map(({ body, title, app }) => ({ body, title, app })),
      );
      expect(
        read.map(
          (p) =>
            p && [
              p.kind,
              p.amount.trim(),
              p.currency,
              p.merchant,
              p.card ?? "",
              p.cardDigits ?? "",
            ],
        ),
      ).toEqual(alerts.map((a) => a.expected));
    },
  );

  it("reads Wallet's amount and card label in any region's format", { timeout: 60_000 }, () => {
    const read = run(
      "wallet",
      wallet.map(({ amount, card }) => ({ amount, card })),
    );
    expect(
      read.map((p) => p && [p.amount.trim(), p.currency, p.card ?? "", p.cardDigits ?? ""]),
    ).toEqual(wallet.map((w) => w.expected));
  });
});
