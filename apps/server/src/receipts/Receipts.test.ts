import { assert, describe, it } from "vite-plus/test";

import { isReceiptCode } from "./qr.ts";
import * as Receipts from "./Receipts.ts";

// Made up, in the layout of real tickets: 48 columns, thousands apart with a no-break space.
const ticket = (items: string, footer: string, total: string, kind = "Сату/Продажа") =>
  [
    '              ТОО "Берёзка"',
    "              БСН/БИН 000000000000",
    `                  ${kind}`,
    "УАҚЫТЫ/ВРЕМЯ: 27.11.2026 19:29:57",
    "***********************************************",
    ...items.split("\n"),
    "------------------------------------------------",
    ...footer.split("\n"),
    `БАРЛЫҒЫ/ИТОГО: ${total}`,
  ].map((line) => ({ text: line.replaceAll("~", "\u00A0").padEnd(48) }));
const basket = (items: string, footer: string, total: string, kind?: string) =>
  Receipts.parseTicket(ticket(items, footer, total, kind), 398);
const itemsOf = (receipt: ReturnType<typeof basket>) =>
  receipt.items.map(({ name, price, quantity, sum }) => [name, quantity, price, sum]);

describe("fiscal receipts", () => {
  it("uses only fixed operator endpoints and no other QR parameters", () => {
    assert.strictEqual(
      Receipts.operatorUrl("http://consumer.wofd.kz/?f=1&i=2&t=20261201T102030&extra=private")
        ?.href,
      "https://cabinet.wofd.kz/api/tickets?registrationNumber=1&ticketNumber=2&ticketDate=2026-12-01",
    );
    assert.isUndefined(Receipts.operatorUrl("https://evil.wofd.kz/?f=1&i=2&t=20261201T102030"));
  });
  it("tells a receipt or a till that is not there from an answer it cannot read", () => {
    for (const answer of [
      { found: 0 },
      { data: { found: "0" } },
      { code: 5, text: "Касса не найдена" },
      { error: { code: 5, text: "Касса не найдена" } },
    ]) {
      assert.isUndefined(Receipts.linesOf(answer));
    }
    const ticket = [{ text: "Shop" }];
    assert.deepStrictEqual(Receipts.linesOf({ data: { found: 1, ticket } }), ticket);
    assert.throws(() => Receipts.linesOf({ code: 13 }));
  });
  it("reads a KOFD ticket: thousands, free extras, a price without a unit", () => {
    const receipt = basket(
      `Обед большой
1 (Штука) x 0,00₸                        = 0,00₸
                                      НДС  0,00₸
Бургер
2 (Штука) x 1~700,50₸                = 3~401,00₸
                                    НДС  468,97₸
Хлеб (КОД:160692)
0,5 x 200,00₸                          = 100,00₸
NTIN: 0200000000000`,
      "    Банковская карта:                  3~501,00₸",
      "3~501,00₸",
      "Продажа",
    );
    assert.deepStrictEqual(itemsOf(receipt), [
      ["Обед большой", 1, 0, 0],
      ["Бургер", 2, 1700.5, 3401],
      ["Хлеб", 0.5, 200, 100],
    ]);
    assert.strictEqual(
      JSON.stringify({ ...receipt, items: [] }),
      '{"sum":3501,"instrument":398,"date":"2026-11-27","time":"19:29:57.000","operation":"sale",' +
        String.raw`"payee":"ТОО \"Берёзка\"","address":null,"inn":null,"cashSum":null,"cardSum":3501,"items":[]}`,
    );
  });

  it("reads a WOFD ticket: wrapped names, rounding, discounts, two ways to pay", () => {
    const receipt = basket(
      `1. 2000000000000: Филе ЦБ Курица Рябая на подл
ожке кг
0,796 (Килограмм/Килограмм) x 2~540,00₸= 2~021,84₸
                                ҚҚС/НДС  278,87₸
ЖЕҢІЛДІК/СКИДКА
Коррекция округления                       0,84₸
Витамины
1 (Дана/Штука) x 415,00₸               = 415,00₸
010000000000000021KCaEyWM9EUCVP
GTIN: 00000000000000
ЖЕҢІЛДІК/СКИДКА
Скидка                                    37,00₸
                                  ҚҚС/НДС  5,10₸
ҮСТЕМЕ БАҒА/НАЦЕНКА
Наценка                                    1,00₸`,
      `    Наличные:                          1~000,00₸
    Банк картасы/Банковская карта:       400,00₸
    Мобильді/Мобильный:                1~000,00₸`,
      "2~400,00₸",
    );
    assert.deepStrictEqual(itemsOf(receipt), [
      ["Филе ЦБ Курица Рябая на подложке кг", 0.796, 2540, 2021],
      ["Витамины", 1, 415, 415],
    ]);
    assert.strictEqual(receipt.cashSum, 1000);
    assert.strictEqual(receipt.cardSum, 1400);
  });

  it("refuses a ticket with a line it cannot read or a total that does not match", () => {
    const item = "Хлеб\n1 x 200,00₸ = 200,00₸";
    assert.strictEqual(basket(item, "", "200,00₸", "Возврат продажи").operation, "refund");
    assert.throws(() => basket(`${item}\nЧто-то новое 5,00₸`, "", "200,00₸"));
    assert.throws(() => basket(item, "", "1~200,00₸"));
  });

  it("recognises the QR codes of Russian and Kazakh receipts", () => {
    for (const code of [
      "t=20240315T1405&s=1234.50&fn=9999078900001234&i=12345&fp=1234567890&n=1",
      "t=20240315T140530&s=10,5&fn=1&i=2&fp=3",
      " https://consumer.oofd.kz/?i=123456789&f=010101010101&s=2500.00&t=20240315T140530 ",
      "http://ofd1.kz/t/?i=1&f=2",
    ]) {
      assert.isTrue(isReceiptCode(code), code);
    }
    for (const code of [
      "",
      "aqprobe-not-a-receipt",
      "t=bad&s=1&fn=1&i=1&fp=1",
      "t=20240230T1405&s=1&fn=1&i=1&fp=1",
      "t=20240315T1405&s=x&fn=1&i=1&fp=1",
      "t=20240315T1405&s=1&i=1&fp=1",
      "https://example.com/?i=1&f=2",
      "https://ofd1.kz/?i=1",
      "https://evilofd1.kz/?i=1&f=2",
    ]) {
      assert.isFalse(isReceiptCode(code), code);
    }
  });
});
