import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { z } from "zod/mini";

import { paymentPayload } from "./payments.ts";

// Runs shortcuts/Payment.swift itself, so only where there is a Swift compiler.

const alerts = {
  "Покупка 3 490 ₸. MAGNUM. Карта *1234.": ["expense", "3 490", "₸", "MAGNUM"],
  "Kaspi Gold\nПокупка: 12 500,50 ₸\nMAGNUM CASH&CARRY\nДоступно: 90 000 ₸": [
    "expense",
    "12 500,50",
    "₸",
    "MAGNUM CASH&CARRY",
  ],
  "Halyk: Purchase 5,000.00 KZT STARBUCKS card *1234": ["expense", "5,000.00", "KZT", "STARBUCKS"],
  "Оплата по QR-коду 700 тг, Кофейня": ["expense", "700", "ТГ", "Кофейня"],
  "Подписка 2 990 ₸ APPLE.COM/BILL": ["expense", "2 990", "₸", "APPLE.COM/BILL"],
  "Возврат 3 490 ₸. MAGNUM": ["refund", "3 490", "₸", "MAGNUM"],
  "Перевод 10 000 ₸. Асель К.": ["transfer", "10 000", "₸", "Асель К"],
  // a card number is no payee
  "Покупка 100 ₸. Карта 1234567812345678": ["expense", "100", "₸", ""],
  "Код подтверждения 1234. Покупка 3 490 ₸": null,
  "Покупка 3 490 ₸ отклонена": null,
  "Покупка 3 490 ₸: недостаточно средств": null,
  "Purchase 3,490 KZT declined": null,
  "Начислен кэшбэк 300 ₸": null,
  "Скидка 50% на первую покупку": null,
};
const wallet = {
  "1 850,00 ₸": ["1 850,00", "₸"],
  "KZT 1,850.00": ["1,850.00", "KZT"],
  "US$5.50": ["5.50", "US$"],
  "$5.50": ["5.50", "$"],
  "1850": ["1850", "KZT"],
  "about 5": ["", "KZT"],
};

describe.skipIf(process.platform !== "darwin")("Payment.swift", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "payment-"));
  afterAll(() => rmSync(dir, { recursive: true }));
  const run = (source: string, inputs: ReadonlyArray<string>) => {
    const main = path.join(dir, "main.swift");
    writeFileSync(
      main,
      `import Foundation
      for text in CommandLine.arguments.dropFirst() {
        let payment: Payment? = ${source}
        print(String(decoding: try JSONEncoder().encode(payment), as: UTF8.self))
      }`,
    );
    const out = path.join(dir, "main");
    const parser = path.join(import.meta.dirname, "../../shortcuts/Payment.swift");
    execFileSync("swiftc", [parser, main, "-o", out]);
    const lines = execFileSync(out, inputs, { encoding: "utf8" }).trim().split("\n");
    return lines.map((line) => z.nullable(paymentPayload).parse(JSON.parse(line)));
  };

  it("reads a bank's alert about a payment, and nothing of the others", { timeout: 60_000 }, () => {
    const read = run(".bank(text)", Object.keys(alerts));
    expect(read.map((p) => p && [p.kind, p.amount.trim(), p.currency, p.merchant])).toEqual(
      Object.values(alerts),
    );
  });

  it("reads Wallet's amount in any region's format", { timeout: 60_000 }, () => {
    const read = run('.wallet(text, merchant: "Shop", currency: "KZT")', Object.keys(wallet));
    expect(read.map((p) => p && [p.amount.trim(), p.currency])).toEqual(Object.values(wallet));
  });
});
