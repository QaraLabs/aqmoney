import { IoAirplane, IoCar, IoCard, IoCash, IoWallet } from "react-icons/io5";
import type { IconType } from "react-icons";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

// An invented year of one person's accounts, day by day (DESIGN.md, Landing). It is a ledger of uneven
// events, so the balances look as real ones do: the pay lands on one card and leaves it in parts, the
// card for shopping drains until the next part, cash is taken out now and then, the deposit mostly lies
// still, and a fund is saved up for a holiday and spent on it.

export interface Account {
  readonly name: () => string;
  readonly icon: IconType;
  readonly color: string;
  /** Owed, so it counts against the total. */
  readonly debt?: boolean;
}

const KASPI: Account = { name: () => "Kaspi Gold", icon: IoCard, color: "var(--flow-5)" };
const HALYK: Account = { name: () => "Halyk", icon: IoCard, color: "var(--flow-3)" };
const CASH: Account = { name: m.landing_account_cash, icon: IoCash, color: "var(--flow-2)" };
const DEPOSIT: Account = {
  name: m.landing_account_deposit,
  icon: IoWallet,
  color: "var(--flow-1)",
};
const FUND: Account = {
  name: m.landing_account_fund,
  icon: IoAirplane,
  color: "var(--land-ember)",
};
const LOAN: Account = {
  name: m.landing_account_loan,
  icon: IoCar,
  color: "var(--flow-6)",
  debt: true,
};
export const ACCOUNTS = [KASPI, HALYK, CASH, DEPOSIT, FUND, LOAN];

/** What moved between two accounts, or into or out of them all, on a day of the year. */
type Move = readonly [day: number, amount: number, from: Account | null, to: Account | null];

const MOVES: ReadonlyArray<Move> = [
  // the pay, a little later or earlier each month, with two bonuses
  ...(
    [
      [11, 588_000],
      [44, 588_000],
      [72, 604_500],
      [101, 871_000],
      [135, 604_500],
      [163, 604_500],
      [196, 641_200],
      [224, 641_200],
      [257, 612_800],
      [288, 641_200],
      [316, 641_200],
      [348, 938_400],
    ] as const
  ).flatMap(([day, pay]): ReadonlyArray<Move> => [
    [day, pay, null, HALYK],
    // the rent goes out of it, then the car
    [day + 2, 180_000, HALYK, null],
    [day + 5, 71_300, HALYK, LOAN],
  ]),
  // what is moved to the card for shopping
  [12, 140_000, HALYK, KASPI],
  [24, 95_000, HALYK, KASPI],
  [45, 210_000, HALYK, KASPI],
  [61, 45_000, HALYK, KASPI],
  [75, 120_000, HALYK, KASPI],
  [84, 90_000, HALYK, KASPI],
  [102, 190_000, HALYK, KASPI],
  [118, 40_000, HALYK, KASPI],
  [136, 180_000, HALYK, KASPI],
  [152, 60_000, HALYK, KASPI],
  [167, 230_000, HALYK, KASPI],
  [199, 200_000, HALYK, KASPI],
  [212, 130_000, HALYK, KASPI],
  [226, 260_000, HALYK, KASPI],
  [259, 160_000, HALYK, KASPI],
  [271, 150_000, HALYK, KASPI],
  [291, 230_000, HALYK, KASPI],
  [318, 200_000, HALYK, KASPI],
  [331, 110_000, HALYK, KASPI],
  [349, 310_000, HALYK, KASPI],
  // work on the side
  [55, 145_000, null, KASPI],
  [181, 88_000, null, KASPI],
  [241, 210_000, null, KASPI],
  [303, 62_000, null, KASPI],
  // the large purchases
  [47, 94_900, KASPI, null],
  [105, 189_990, KASPI, null],
  [170, 76_400, KASPI, null],
  [243, 158_300, KASPI, null],
  [293, 112_600, KASPI, null],
  [352, 134_700, KASPI, null],
  [262, 236_000, HALYK, null],
  // cash
  [33, 50_000, HALYK, CASH],
  [34, 41_000, CASH, null],
  [108, 60_000, HALYK, CASH],
  [139, 57_000, CASH, null],
  [172, 70_000, HALYK, CASH],
  [176, 78_000, CASH, null],
  [262, 40_000, HALYK, CASH],
  [264, 35_000, CASH, null],
  [340, 70_000, KASPI, CASH],
  [344, 51_000, CASH, null],
  // the deposit
  [18, 90_000, HALYK, DEPOSIT],
  [104, 120_000, HALYK, DEPOSIT],
  [205, 400_000, DEPOSIT, HALYK],
  [206, 385_000, HALYK, null],
  [230, 120_000, HALYK, DEPOSIT],
  [320, 250_000, HALYK, DEPOSIT],
  [350, 220_000, HALYK, DEPOSIT],
  // the holiday, in June, and the next one
  [48, 70_000, HALYK, FUND],
  [78, 85_000, HALYK, FUND],
  [109, 60_000, HALYK, FUND],
  [141, 70_000, HALYK, FUND],
  [165, 50_000, HALYK, FUND],
  [173, 186_400, FUND, null],
  [177, 121_000, FUND, null],
  [183, 17_300, FUND, null],
  [188, 6800, FUND, null],
  [294, 60_000, HALYK, FUND],
  [351, 95_000, HALYK, FUND],
];

const LENGTH = 366;
/** The same unevenness on every visit: 0 to 1. */
const uneven = (day: number) => {
  const value = Math.sin((day + 1) * 12.9898) * 43_758.5453;
  return value - Math.floor(value);
};

export interface Day {
  readonly date: Date;
  /** The accounts' balances, whole tenge, in the order of `ACCOUNTS`. */
  readonly balances: ReadonlyArray<number>;
}

export const YEAR: ReadonlyArray<Day> = (() => {
  const balances = new Map([
    [KASPI, 74_300],
    [HALYK, 41_900],
    [CASH, 12_500],
    [DEPOSIT, 1_460_000],
    [FUND, 0],
    [LOAN, 1_284_000],
  ]);
  const change = (account: Account | null, amount: number) => {
    if (account) {
      balances.set(account, (balances.get(account) ?? 0) + amount);
    }
  };
  return Array.from({ length: LENGTH }, (_, day) => {
    for (const [on, amount, from, to] of MOVES) {
      if (on === day) {
        change(from, -amount);
        // what goes to a loan makes it smaller
        change(to, to?.debt ? -amount : amount);
      }
    }
    // every day's shops: nothing on many days, much on a few, and less when there is little left
    const appetite = uneven(day);
    const left = balances.get(KASPI) ?? 0;
    const spent = appetite < 0.3 ? 0 : Math.round(Math.min(appetite ** 4 * 36_000 + 900, left / 4));
    change(KASPI, -spent);
    if (day % 30 === 20) {
      change(DEPOSIT, Math.round((balances.get(DEPOSIT) ?? 0) * 0.011));
    }
    return {
      date: new Date(2025, 11, 18 + day),
      balances: ACCOUNTS.map((account) => balances.get(account) ?? 0),
    };
  });
})();
