import { expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";

import { rateCurrencies } from "./rate-currencies.ts";

it("shows available common rates once, keeps other used currencies and omits the base", () => {
  const demo = demoDiff(new Date(2026, 10, 18));
  const { KZT, USD, USDT } = demoIds.instrument;
  const instruments = new Map(demo.instrument?.map((i) => [i.id, i]));
  const accountsById = new Map(demo.account?.map((a) => [a.id, a]));
  const codes = rateCurrencies({ currency: KZT, instruments, accountsById }, []).map(
    (i) => i.shortTitle,
  );
  expect(codes).toEqual(["USD", "EUR", "RUB", "CNY", "GBP", "KGS", "UZS", "TRY", "USDT"]);

  const available = new Set<number>([USD, KZT, USDT]);
  const cash = new Map([...instruments].filter(([id]) => available.has(id)));
  const ledger = { currency: USD, instruments: cash, accountsById: new Map() };
  expect(rateCurrencies(ledger, []).map((i) => i.id)).toEqual([KZT]);
  const exchange = { incomeInstrument: USD, outcomeInstrument: USDT };
  expect(rateCurrencies(ledger, [exchange]).map((i) => i.id)).toEqual([KZT, USDT]);
});
