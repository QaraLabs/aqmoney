// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";

import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { money } from "@aqmoney/core/lib/money.ts";

import { DayHeader } from "./day-header.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

const KZT = 10_543;
const none = { money: money(0, KZT), rateDate: null };
const day = (date: string): DayGroup => ({ date, transactions: [], expenses: none, income: none });

async function heading(group: DayGroup) {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => {
    createRoot(container).render(<DayHeader group={group} currency={{ shortTitle: "KZT" }} />);
  });
  return container.querySelector("h3")?.textContent;
}

test("rows dated at the epoch are headed as opening balances, not as a day in 1970", async () => {
  expect(await heading(day("1970-01-01"))).toBe("Opening balances");
  expect(await heading(day("2024-05-07"))).toBe("Tuesday, 7 May 2024");
});
