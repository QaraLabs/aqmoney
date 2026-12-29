import { describe, expect, it } from "vite-plus/test";

import { money } from "./money.ts";
import type { InstrumentId } from "./money.ts";
import { safeToSpend } from "./safe-to-spend.ts";
import { demoIds } from "#/shared/api/zenmoney/fixture.ts";

const KZT: InstrumentId = demoIds.instrument.KZT;
const m = (value: number) => money(value, KZT);
const day = (total: number, income = 0) => ({ total: m(total), income: m(income) });

describe("safe to spend", () => {
  it("takes what was spent and what is still planned from the month's whole income", () => {
    const got = safeToSpend({
      received: m(500),
      spent: m(200),
      ahead: [day(200), day(250), day(300, 100)],
    });
    expect(got.income).toEqual(m(600));
    expect(got.planned).toEqual(m(100));
    expect(got.safe).toEqual(m(300));
    expect(got.perDay).toEqual(m(100));
  });

  it("rounds the daily figure down, so spending it every day never goes over", () => {
    const got = safeToSpend({ received: m(100), spent: m(0), ahead: [day(0), day(0), day(0)] });
    expect(got.perDay).toEqual(m(33));
  });

  it("is short, with no daily figure, when plans and spending pass the income", () => {
    const got = safeToSpend({ received: m(100), spent: m(80), ahead: [day(80), day(150)] });
    expect(got.safe).toEqual(m(-50));
    expect(got.perDay).toBeNull();
  });
});
