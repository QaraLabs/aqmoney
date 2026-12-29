import { expect, it } from "vite-plus/test";

import { currencyName } from "./currency-name.ts";

it("names a standard currency in the UI language", () => {
  const tenge = { shortTitle: "KZT", title: "Tenge" };
  expect(currencyName(tenge, "ru")).toBe("казахстанский теңге");
  expect(currencyName(tenge, "kk")).toMatch(/теңге/i);
  expect(currencyName(tenge, "en")).toMatch(/tenge/i);
});

it("keeps the source name for instruments without a localized currency name", () => {
  expect(currencyName({ shortTitle: "BTC", title: "Bitcoin" }, "ru")).toBe("Bitcoin");
  expect(currencyName({ shortTitle: "USDT", title: "Tether" }, "ru")).toBe("Tether");
});
