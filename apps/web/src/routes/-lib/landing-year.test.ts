import { expect, it } from "vite-plus/test";

import { YEAR } from "./landing-year.ts";

it("never spends money an account does not have", () => {
  const overdrawn = YEAR.filter(({ balances }) => balances.some((balance) => balance < 0));
  expect(overdrawn).toEqual([]);
});
