// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";

import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { money } from "@aqmoney/core/lib/money.ts";

import { Amount } from "./amount.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

const KZT = { shortTitle: "KZT" };
const USDT = { shortTitle: "USDT" };

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => {
    createRoot(container).render(element);
  });
  const amount = container.querySelector("[data-slot=amount]");
  if (!amount) {
    throw new Error("No amount rendered");
  }
  return amount;
}

test("income leads with a plus; a whole amount has no minor units", async () => {
  const amount = await render(
    <Amount value={money(26_320, 10_543)} currency={KZT} tone="income" />,
  );
  expect(amount.textContent).toBe("+26\u00a0320\u00a0₸");
});

test("minor units that are not zero share the ink of the integer part", async () => {
  const amount = await render(<Amount value={money(623_362.47, 10_543)} currency={KZT} />);
  expect(amount.textContent).toBe("623\u00a0362.47\u00a0₸");
  expect(amount.children).toHaveLength(0);
});

test("a negative balance uses the minus sign, not a hyphen", async () => {
  const amount = await render(
    <Amount value={money(-7.5, 90_001)} currency={USDT} tone="negative" />,
  );
  expect(amount.textContent).toMatch(/^−7\.50\sUSDT$/);
});

test("a hidden amount shows dots and the currency, never the digits", async () => {
  const amount = await render(<Amount value={money(8_519_200, 10_543)} currency={KZT} hidden />);
  expect(amount.textContent).not.toMatch(/\d/);
  expect(amount.textContent).toContain("••••");
});

test("the currency symbol follows the number, after a no-break space", async () => {
  const amount = await render(<Amount value={money(31_240, 10_543)} currency={KZT} />);
  expect(amount.textContent).toBe("31 240 ₸");
});

test("a new currency format re-renders the amount in place", async () => {
  const amount = await render(<Amount value={money(-123_456.78, 10_543)} currency={KZT} />);
  expect(amount.textContent).toBe("−123 456.78 ₸");
  await act(async () => {
    currencyFormat.set("comma-point");
  });
  expect(amount.textContent).toBe("−₸123,456.78");
  await act(async () => {
    currencyFormat.set("auto");
  });
});
