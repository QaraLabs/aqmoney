// Synthetic demo dataset in the shape of a full-sync response: a person in Almaty who banks with Kaspi, Halyk and
// Freedom, shops at Kazakh chains and keeps some savings in dollars, euros and USDT. The banks and merchants are real
// names and ZenMoney's public ids (instruments USD 1, RUB 2, EUR 3, KZT 10543; the banks' company ids, which pick
// their logos); every amount, person and employer is invented. Dates are relative to `now`, so the demo always
// looks current. Balances follow ZenMoney's balance rule (fixture.test.ts checks them).
import type {
  Account,
  Budget,
  Company,
  DiffResponse,
  Reminder,
  ReminderMarker,
  Tag,
  Transaction,
} from "./schema";
import { accountBalance } from "./source";

const USER = 100001;
const USD = 1;
const RUB = 2;
const EUR = 3;
const KZT = 10543;
/** Invented id: ZenMoney lists crypto under its own ids. */
const USDT = 90001;

export const demoIds = {
  user: USER,
  instrument: { USD, RUB, EUR, KZT, USDT },
  account: {
    wallet: "10000000-0000-4000-8000-000000000001",
    card: "10000000-0000-4000-8000-000000000002",
    usdCard: "10000000-0000-4000-8000-000000000003",
    deposit: "10000000-0000-4000-8000-000000000004",
    usdt: "10000000-0000-4000-8000-000000000005",
    debt: "10000000-0000-4000-8000-000000000006",
    savingsUsd: "10000000-0000-4000-8000-000000000007",
    savingsEur: "10000000-0000-4000-8000-000000000008",
    loan: "10000000-0000-4000-8000-000000000009",
    /** Paid off and archived, as ZenMoney still lists it under Loans. */
    oldLoan: "10000000-0000-4000-8000-00000000000a",
    /** Emptied and archived. */
    oldCard: "10000000-0000-4000-8000-00000000000b",
    /** A business card kept out of the balance, listed with the other cards. */
    businessCard: "10000000-0000-4000-8000-00000000000c",
    /** The tenge side of the card whose dollar side is `usdCard`: one card in two currencies. */
    freedomCard: "10000000-0000-4000-8000-00000000000d",
    depositUsd: "10000000-0000-4000-8000-00000000000e",
    /** Another client's data account: hidden and never written. */
    service: "10000000-0000-4000-8000-0000000000ff",
  },
  tag: {
    food: "20000000-0000-4000-8000-000000000001",
    groceries: "20000000-0000-4000-8000-000000000002",
    cafe: "20000000-0000-4000-8000-000000000003",
    transport: "20000000-0000-4000-8000-000000000004",
    taxi: "20000000-0000-4000-8000-000000000005",
    home: "20000000-0000-4000-8000-000000000006",
    rent: "20000000-0000-4000-8000-000000000007",
    utilities: "20000000-0000-4000-8000-000000000008",
    salary: "20000000-0000-4000-8000-000000000009",
    interest: "20000000-0000-4000-8000-00000000000a",
    gifts: "20000000-0000-4000-8000-00000000000b",
    household: "20000000-0000-4000-8000-00000000000c",
    coffee: "20000000-0000-4000-8000-00000000000d",
    fuel: "20000000-0000-4000-8000-00000000000e",
    health: "20000000-0000-4000-8000-00000000000f",
    leisure: "20000000-0000-4000-8000-000000000010",
    sideIncome: "20000000-0000-4000-8000-000000000011",
    freelance: "20000000-0000-4000-8000-000000000012",
    shopping: "20000000-0000-4000-8000-000000000013",
    sport: "20000000-0000-4000-8000-000000000014",
  },
  merchant: {
    magnum: "30000000-0000-4000-8000-000000000001",
    coffeeBoom: "30000000-0000-4000-8000-000000000002",
    yandexGo: "30000000-0000-4000-8000-000000000003",
    arman: "30000000-0000-4000-8000-000000000004",
    small: "30000000-0000-4000-8000-000000000005",
    wolt: "30000000-0000-4000-8000-000000000006",
    helios: "30000000-0000-4000-8000-000000000007",
    europharma: "30000000-0000-4000-8000-000000000008",
    deletedShop: "30000000-0000-4000-8000-000000000009",
    alseco: "30000000-0000-4000-8000-00000000000a",
    kinopark: "30000000-0000-4000-8000-00000000000b",
    technodom: "30000000-0000-4000-8000-00000000000c",
    kaspiShop: "30000000-0000-4000-8000-00000000000d",
    invictus: "30000000-0000-4000-8000-00000000000e",
  },
  reminder: {
    rent: "40000000-0000-4000-8000-000000000001",
    gym: "40000000-0000-4000-8000-000000000002",
    icloud: "40000000-0000-4000-8000-000000000003",
    service: "40000000-0000-4000-8000-0000000000ff",
  },
  marker: {
    rent0: "50000000-0000-4000-8000-000000000001",
    rent1: "50000000-0000-4000-8000-000000000002",
    rent2: "50000000-0000-4000-8000-000000000003",
    gym: "50000000-0000-4000-8000-000000000004",
    icloud: "50000000-0000-4000-8000-000000000005",
    gymMissed: "50000000-0000-4000-8000-000000000006",
    service: "50000000-0000-4000-8000-0000000000ff",
  },
} as const;

const A = demoIds.account;
const T = demoIds.tag;
const M = demoIds.merchant;

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Unix seconds at noon UTC of a date. */
const at = (date: string) => Date.parse(`${date}T12:00:00Z`) / 1000;

/** Demo full-sync response as of `now` (local calendar). */
export function demoDiff(now: Date = new Date()): DiffResponse {
  const daysAgo = (days: number) =>
    isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  // the same day of month, `months` later, clamped to the month's last day as ZenMoney reminders do
  const addMonths = (date: string, months: number) => {
    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    const last = new Date(y, m - 1 + months + 1, 0).getDate();
    return isoDate(new Date(y, m - 1 + months, Math.min(d, last)));
  };
  const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
  const today = daysAgo(0);
  const rentDates = [0, 1, 2].map((k) => addMonths(daysAgo(33), k));
  const salaryDates = [0, 1].map((k) => addMonths(daysAgo(40), k));
  const changedAt = at(daysAgo(60));

  const account = (
    a: Partial<Account> & Pick<Account, "id" | "type" | "title" | "instrument">,
  ): Account => ({
    changed: changedAt,
    user: USER,
    role: null,
    company: null,
    syncID: null,
    balance: 0,
    startBalance: 0,
    creditLimit: 0,
    inBalance: true,
    savings: false,
    enableCorrection: false,
    balanceCorrectionType: "request",
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...a,
  });

  // As in ZenMoney: a top-level category usually has a colour and an icon, a subcategory its own
  // icon and no colour (it is shown in its parent's). Gifts has neither, like a category made
  // without picking any.
  const tag = (
    id: string,
    title: string,
    parent: string | null,
    {
      icon = null,
      color = null,
      income = false,
      required = null,
    }: {
      icon?: string | null;
      color?: number | null;
      income?: boolean;
      required?: boolean | null;
    } = {},
  ): Tag => ({
    id,
    changed: changedAt,
    user: USER,
    title,
    parent,
    icon,
    picture: null,
    color,
    showIncome: income,
    showOutcome: !income,
    budgetIncome: income,
    budgetOutcome: !income,
    required,
    archive: false,
    staticId: null,
  });

  const tx = (n: number, date: string, legs: Partial<Transaction>): Transaction => ({
    id: `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    changed: at(date) + 60,
    created: at(date),
    user: USER,
    deleted: false,
    hold: null,
    viewed: true,
    source: null,
    qrCode: null,
    incomeBankID: null,
    outcomeBankID: null,
    incomeInstrument: KZT,
    incomeAccount: A.card,
    income: 0,
    outcomeInstrument: KZT,
    outcomeAccount: A.card,
    outcome: 0,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    date,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...legs,
  });
  /** Expense: one account on both legs, income 0. */
  const expense = (
    n: number,
    date: string,
    accountId: string,
    instrument: number,
    outcome: number,
    tags: string[] | null,
    more: Partial<Transaction> = {},
  ) =>
    tx(n, date, {
      incomeAccount: accountId,
      outcomeAccount: accountId,
      incomeInstrument: instrument,
      outcomeInstrument: instrument,
      income: 0,
      outcome,
      tag: tags,
      ...more,
    });
  /** Income: one account on both legs, outcome 0. */
  const income = (
    n: number,
    date: string,
    accountId: string,
    instrument: number,
    amount: number,
    tags: string[] | null,
    more: Partial<Transaction> = {},
  ) =>
    tx(n, date, {
      incomeAccount: accountId,
      outcomeAccount: accountId,
      incomeInstrument: instrument,
      outcomeInstrument: instrument,
      income: amount,
      outcome: 0,
      tag: tags,
      ...more,
    });
  /** Transfer (also debt operations): two accounts, both amounts positive, each in its account's currency. */
  const transfer = (
    n: number,
    date: string,
    from: string,
    fromInstrument: number,
    outcome: number,
    to: string,
    toInstrument: number,
    amount: number,
    more: Partial<Transaction> = {},
  ) =>
    tx(n, date, {
      outcomeAccount: from,
      outcomeInstrument: fromInstrument,
      outcome,
      incomeAccount: to,
      incomeInstrument: toInstrument,
      income: amount,
      tag: null,
      ...more,
    });

  type Legs = Pick<
    Reminder,
    | "incomeAccount"
    | "outcomeAccount"
    | "incomeInstrument"
    | "outcomeInstrument"
    | "income"
    | "outcome"
    | "tag"
    | "merchant"
    | "payee"
    | "comment"
  >;
  const rent: Legs = {
    incomeAccount: A.card,
    outcomeAccount: A.card,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: 0,
    outcome: 180000,
    tag: [T.rent],
    merchant: null,
    payee: "Landlord",
    comment: null,
  };
  // How some other clients keep their settings: income 1 on a dedicated zero-balance account, JSON comment.
  const service: Legs = {
    incomeAccount: A.service,
    outcomeAccount: A.service,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: 1,
    outcome: 0,
    tag: null,
    merchant: null,
    payee: null,
    comment: '{"type":"settings","payload":{"theme":"dark"}}',
  };

  // the gym on the 2nd and iCloud on the 15th: plans with only their next date marked (and the
  // gym's last one, missed), nothing paid through them
  const gym: Legs = {
    ...rent,
    outcome: 25000,
    tag: [T.sport],
    merchant: M.invictus,
    payee: "Invictus Fitness",
    comment: "Monthly membership",
  };
  const icloud: Legs = {
    ...rent,
    incomeAccount: A.usdCard,
    outcomeAccount: A.usdCard,
    incomeInstrument: USD,
    outcomeInstrument: USD,
    outcome: 18.99,
    tag: [T.utilities],
    payee: "Apple",
    comment: "iCloud+ 2 TB",
  };
  const nextDay = (day: string) =>
    today.slice(8) <= day
      ? `${today.slice(0, 8)}${day}`
      : `${addMonths(today, 1).slice(0, 8)}${day}`;
  const monthly = (id: string, legs: Legs, startDate: string): Reminder => ({
    id,
    changed: changedAt,
    user: USER,
    ...legs,
    interval: "month",
    step: 1,
    points: [0],
    startDate,
    endDate: null,
    notify: true,
  });

  const reminders: Reminder[] = [
    monthly(demoIds.reminder.gym, gym, `${addMonths(today, -14).slice(0, 8)}02`),
    monthly(demoIds.reminder.icloud, icloud, `${addMonths(today, -14).slice(0, 8)}15`),
    {
      id: demoIds.reminder.rent,
      changed: changedAt,
      user: USER,
      ...rent,
      interval: "month",
      step: 1,
      points: [0],
      startDate: rentDates[0] ?? today,
      endDate: null,
      notify: true,
    },
    {
      id: demoIds.reminder.service,
      changed: changedAt,
      user: USER,
      ...service,
      interval: null,
      step: 0,
      points: [0],
      startDate: today,
      endDate: today,
      notify: false,
    },
  ];

  const marker = (
    id: string,
    reminder: string,
    legs: Legs,
    date: string,
    state: string,
  ): ReminderMarker => ({
    id,
    changed: changedAt,
    user: USER,
    ...legs,
    date,
    reminder,
    state,
    notify: false,
    isForecast: false,
  });

  const [rent0 = today, rent1 = today, rent2 = today] = rentDates;
  const [salary0 = today, salary1 = today] = salaryDates;
  const markers: ReminderMarker[] = [
    marker(demoIds.marker.rent0, demoIds.reminder.rent, rent, rent0, "processed"),
    marker(demoIds.marker.rent1, demoIds.reminder.rent, rent, rent1, "processed"),
    marker(demoIds.marker.rent2, demoIds.reminder.rent, rent, rent2, "planned"),
    marker(demoIds.marker.service, demoIds.reminder.service, service, today, "planned"),
    marker(demoIds.marker.gym, demoIds.reminder.gym, gym, nextDay("02"), "planned"),
    // the gym's last date went by with nothing recorded or skipped: a missed one
    marker(
      demoIds.marker.gymMissed,
      demoIds.reminder.gym,
      gym,
      addMonths(nextDay("02"), -1),
      "planned",
    ),
    marker(demoIds.marker.icloud, demoIds.reminder.icloud, icloud, nextDay("15"), "planned"),
  ];

  const transactions: Transaction[] = [
    transfer(1, daysAgo(58), A.card, KZT, 500000, A.deposit, KZT, 500000, {
      comment: "Deposit opening",
    }),
    income(2, daysAgo(30), A.deposit, KZT, 6041.67, [T.interest]),
    expense(3, rent0, A.card, KZT, 180000, [T.rent], {
      payee: "Landlord",
      reminderMarker: demoIds.marker.rent0,
    }),
    expense(4, daysAgo(50), A.card, KZT, 12450.5, [T.groceries], {
      merchant: M.magnum,
      payee: "Magnum",
      originalPayee: "MAGNUM CASH&CARRY 015",
      mcc: 5411,
      source: "plugin",
      outcomeBankID: "op-1001",
    }),
    income(5, salary0, A.card, KZT, 650000, [T.salary], { payee: "Tengri Soft LLP" }),
    expense(6, daysAgo(45), A.wallet, KZT, 3200, [T.cafe], {
      merchant: M.coffeeBoom,
      payee: "Coffee Boom",
      originalPayee: "COFFEEBOOM.KZ",
    }),
    transfer(7, daysAgo(44), A.card, KZT, 30000, A.wallet, KZT, 30000, { comment: "ATM" }),
    // cross-currency transfer: each leg in its own account's currency
    transfer(8, daysAgo(40), A.freedomCard, KZT, 49500, A.usdCard, USD, 100),
    // card payment in EUR from a KZT card: outcome in KZT, opOutcome in EUR
    expense(9, daysAgo(38), A.card, KZT, 5940.25, [T.cafe], {
      opOutcome: 12,
      opOutcomeInstrument: EUR,
      comment: "Dinner in Prague",
    }),
    // lent to Arman: cash -> debt account
    transfer(10, daysAgo(36), A.wallet, KZT, 15000, A.debt, KZT, 15000, {
      merchant: M.arman,
      payee: "Arman",
    }),
    expense(11, rent1, A.card, KZT, 180000, [T.rent], {
      payee: "Landlord",
      reminderMarker: demoIds.marker.rent1,
    }),
    expense(12, daysAgo(20), A.card, KZT, 9870, [T.groceries], {
      merchant: M.small,
      payee: "Small",
    }),
    income(13, salary1, A.card, KZT, 650000, [T.salary], { payee: "Tengri Soft LLP" }),
    expense(14, daysAgo(12), A.card, KZT, 2350, [T.taxi], {
      merchant: M.yandexGo,
      payee: "Yandex Go",
      originalPayee: "GO.YANDEX TAXI",
    }),
    expense(15, daysAgo(15), A.usdCard, USD, 18.99, [T.utilities], {
      payee: "Apple",
      comment: "iCloud+ 2 TB",
    }),
    // several tags: the first one is the category
    expense(16, daysAgo(8), A.wallet, KZT, 4500, [T.groceries, T.gifts], {
      payee: "Green Bazaar",
      comment: "Flowers and sweets for Mom",
    }),
    // Arman paid part back: debt account -> cash
    transfer(17, daysAgo(6), A.debt, KZT, 10000, A.wallet, KZT, 10000, {
      merchant: M.arman,
      payee: "Arman",
    }),
    // soft-deleted: ignored by balances and reports
    expense(18, daysAgo(4), A.card, KZT, 7777, [T.cafe], { deleted: true }),
    // bank import with payee only, no merchant link
    expense(19, daysAgo(2), A.card, KZT, 23456.78, [T.utilities], {
      merchant: M.alseco,
      payee: "Alseco",
      originalPayee: "ALSECO*1234",
      source: "plugin",
      outcomeBankID: "op-1002",
      hold: false,
    }),
    // KZT to a USDT wallet: `27 750 ₸ → 61,40 USDT`
    transfer(20, daysAgo(3), A.card, KZT, 27750, A.usdt, USDT, 61.4),
    transfer(21, daysAgo(1), A.card, KZT, 100000, A.deposit, KZT, 100000, {
      comment: "Savings top-up",
    }),
    expense(22, today, A.card, KZT, 5320, [T.groceries], {
      merchant: M.magnum,
      payee: "Magnum",
      // scanned in ZenMoney's app: a Kazakh operator's link; the demo answers it with a few groceries
      qrCode: `https://consumer.wofd.kz/?i=1000000000022&f=600000000001&s=5320.00&t=${today.replaceAll("-", "")}T183000`,
    }),
    // Dana lent me money: debt account -> cash, named by the payee text only
    transfer(30, daysAgo(9), A.debt, KZT, 25000, A.wallet, KZT, 25000, { payee: "Dana" }),
    // a renovation loan paid out to the card and repaid monthly; it is still open
    transfer(31, daysAgo(200), A.loan, KZT, 600000, A.card, KZT, 600000, {
      comment: "Renovation loan",
    }),
    ...[170, 140, 110, 80, 50, 20].map((days, k) =>
      transfer(32 + k, daysAgo(days), A.card, KZT, 55000, A.loan, KZT, 55000, {
        comment: "Loan payment",
      }),
    ),
    // a Kaspi Red installment for a phone, paid off in three payments and archived at zero
    transfer(40, daysAgo(380), A.oldLoan, KZT, 120000, A.card, KZT, 120000, {
      comment: "iPhone on Kaspi Red",
    }),
    ...[350, 320, 290].map((days, k) =>
      transfer(41 + k, daysAgo(days), A.card, KZT, 40000, A.oldLoan, KZT, 40000, {
        comment: "Installment payment",
      }),
    ),
    // the old card was emptied into the main one, then archived
    transfer(45, daysAgo(330), A.oldCard, KZT, 35000, A.card, KZT, 35000, {
      comment: "Closing the old card",
    }),
    ...everyday(),
    ...history(),
  ];

  /**
   * The everyday spending and side income of the last two months and this one, so the breakdowns
   * always have categories split into subcategories (coffee and restaurants beside groceries, fuel
   * beside taxis, household beside rent, freelance beside interest), amounts on a parent itself
   * (Food, Side income), and categories with no subcategories (Health, Leisure). A fixed rule by
   * day, never at random.
   */
  function everyday(): Transaction[] {
    const rows: Transaction[] = [];
    let n = 500;
    const from = monthStart(addMonths(today, -2));
    for (let i = 0; daysAgo(i) >= from; i++) {
      const date = daysAgo(i);
      const vary = (base: number, spread: number) => base + ((i * 7919) % spread);
      if (i % 3 === 1)
        rows.push(
          expense(n++, date, A.card, KZT, vary(900, 700), [T.coffee], {
            merchant: M.coffeeBoom,
            payee: "Coffee Boom",
            originalPayee: "COFFEEBOOM.KZ",
          }),
        );
      if (i % 9 === 4)
        rows.push(
          expense(n++, date, A.card, KZT, vary(6500, 5000), [T.cafe], {
            merchant: M.wolt,
            payee: "Wolt",
            originalPayee: "WOLT.COM ALMATY",
          }),
        );
      if (i % 10 === 2)
        rows.push(
          expense(n++, date, A.card, KZT, vary(15000, 4000), [T.fuel], {
            merchant: M.helios,
            payee: "Helios",
            originalPayee: "HELIOS.KZ AZS 31",
          }),
        );
      if (i % 14 === 5)
        rows.push(
          expense(n++, date, A.card, KZT, vary(4000, 5000), [T.household], {
            merchant: M.technodom,
            payee: "Technodom",
            originalPayee: "TECHNODOM.KZ",
          }),
        );
      if (i % 15 === 7)
        rows.push(
          expense(n++, date, A.wallet, KZT, vary(1500, 1500), [T.food], { payee: "Green Bazaar" }),
        );
      if (i % 18 === 6)
        rows.push(
          expense(n++, date, A.card, KZT, vary(3000, 4000), [T.health], {
            merchant: M.europharma,
            payee: "Europharma",
            originalPayee: "EUROPHARMA.KZ 124",
          }),
        );
      if (i % 16 === 10)
        rows.push(
          expense(n++, date, A.card, KZT, vary(3500, 3000), [T.leisure], {
            merchant: M.kinopark,
            payee: "Kinopark",
            originalPayee: "KINOPARK.KZ",
          }),
        );
      if (i % 11 === 3)
        rows.push(
          expense(n++, date, A.card, KZT, vary(14000, 26000), [T.shopping], {
            merchant: M.kaspiShop,
            payee: "Kaspi Shop",
            originalPayee: "KASPI.KZ SHOP",
          }),
        );
      if (date.endsWith("-02"))
        rows.push(
          expense(n++, date, A.card, KZT, 25000, [T.sport], {
            merchant: M.invictus,
            payee: "Invictus Fitness",
            comment: "Monthly membership",
          }),
        );
      if (i % 27 === 1)
        rows.push(
          income(n++, date, A.card, KZT, vary(85000, 35000), [T.freelance], {
            payee: "Upwork",
          }),
        );
      if (i % 40 === 14)
        rows.push(
          income(n++, date, A.card, KZT, vary(12000, 6000), [T.sideIncome], {
            payee: "Kaspi Bonus",
          }),
        );
    }
    return rows;
  }

  /**
   * A year of earlier months (3 to 14 months back, so the last two months above stay as they are) for the Savings and
   * Analytics screens: salary that grew once, rent and everyday spending, monthly dollar savings with interest, euro
   * savings every quarter, one withdrawal for a trip and a refund. Amounts vary by a fixed rule, never at random.
   */
  function history(): Transaction[] {
    // tenge per dollar `k` months ago: it firms from about 518 to 455 over the year, as it did in 2026, so the demo's
    // own rates agree with the historical rates the Savings screen fetches
    const usdRateAt = (k: number) => 455 + k * 4.5;
    const rows: Transaction[] = [];
    let n = 1000;
    // amounts are JSON numbers with at most 2 decimals, as a bank sends them
    const cents = (x: number) => Math.round(x * 100) / 100;
    for (let k = 14; k >= 3; k--) {
      const month = addMonths(today, -k).slice(0, 7);
      const on = (d: number) => `${month}-${pad(d)}`;
      const vary = (base: number, spread: number, salt: number) =>
        base + ((k * 7919 + salt * 104729) % spread);
      const usdRate = usdRateAt(k);
      const eurRate = Math.round(usdRate * 1.1);

      rows.push(
        income(n++, on(5), A.card, KZT, k > 8 ? 600000 : 650000, [T.salary], {
          payee: "Tengri Soft LLP",
        }),
      );
      rows.push(expense(n++, on(3), A.card, KZT, 180000, [T.rent], { payee: "Landlord" }));
      // the weekly shop, mostly at Magnum, sometimes at Small round the corner
      for (const [i, d] of [6, 13, 20, 27].entries()) {
        const [merchant, payee] = i === 2 ? [M.small, "Small"] : [M.magnum, "Magnum"];
        rows.push(
          expense(n++, on(d), A.card, KZT, vary(17000, 9000, i) + 0.5 * (i % 2), [T.groceries], {
            merchant,
            payee,
          }),
        );
      }
      rows.push(
        expense(n++, on(9), A.card, KZT, vary(3500, 2500, 5), [T.cafe], {
          merchant: M.wolt,
          payee: "Wolt",
          originalPayee: "WOLT.COM ALMATY",
        }),
      );
      rows.push(
        expense(n++, on(17), A.card, KZT, vary(2200, 1800, 6), [T.taxi], {
          merchant: M.yandexGo,
          payee: "Yandex Go",
          originalPayee: "GO.YANDEX TAXI",
        }),
      );
      rows.push(
        expense(n++, on(24), A.card, KZT, vary(21000, 9000, 7), [T.utilities], {
          merchant: M.alseco,
          payee: "Alseco",
        }),
      );
      rows.push(
        expense(n++, on(15), A.usdCard, USD, 18.99, [T.utilities], {
          payee: "Apple",
          comment: "iCloud+ 2 TB",
        }),
      );
      rows.push(transfer(n++, on(7), A.card, KZT, 30000, A.wallet, KZT, 30000, { comment: "ATM" }));
      rows.push(expense(n++, on(11), A.wallet, KZT, vary(9000, 6000, 8), [T.cafe]));
      rows.push(expense(n++, on(21), A.wallet, KZT, vary(8000, 7000, 9), [T.gifts]));
      for (const d of [2, 10, 16, 22, 26])
        rows.push(
          expense(n++, on(d), A.card, KZT, vary(900, 700, d), [T.coffee], {
            merchant: M.coffeeBoom,
            payee: "Coffee Boom",
            originalPayee: "COFFEEBOOM.KZ",
          }),
        );
      const at = (merchant: string, payee: string) => ({ merchant, payee });
      rows.push(
        expense(n++, on(12), A.card, KZT, vary(15000, 4000, 10), [T.fuel], at(M.helios, "Helios")),
      );
      rows.push(
        expense(
          n++,
          on(19),
          A.card,
          KZT,
          vary(4000, 5000, 11),
          [T.household],
          at(M.technodom, "Technodom"),
        ),
      );
      rows.push(
        expense(
          n++,
          on(14),
          A.card,
          KZT,
          vary(3000, 4000, 12),
          [T.health],
          at(M.europharma, "Europharma"),
        ),
      );
      rows.push(
        expense(
          n++,
          on(25),
          A.card,
          KZT,
          vary(3500, 3000, 13),
          [T.leisure],
          at(M.kinopark, "Kinopark"),
        ),
      );
      rows.push(
        expense(n++, on(2), A.card, KZT, 25000, [T.sport], {
          merchant: M.invictus,
          payee: "Invictus Fitness",
          comment: "Monthly membership",
        }),
      );
      for (const [i, d] of [8, 23].entries())
        rows.push(
          expense(
            n++,
            on(d),
            A.card,
            KZT,
            vary(12000, 30000, 15 + i),
            [T.shopping],
            at(M.kaspiShop, "Kaspi Shop"),
          ),
        );
      if (k % 2 === 0)
        rows.push(
          income(n++, on(18), A.card, KZT, vary(85000, 35000, 14), [T.freelance], {
            payee: "Upwork",
          }),
        );
      // dollar savings: 500 $ after each salary, and the bank's interest at month end
      rows.push(transfer(n++, on(6), A.card, KZT, 500 * usdRate, A.savingsUsd, USD, 500));
      rows.push(income(n++, on(28), A.savingsUsd, USD, cents((15 - k) * 1.35), [T.interest]));
      if (k % 3 === 2) {
        rows.push(transfer(n++, on(8), A.card, KZT, 150 * eurRate, A.savingsEur, EUR, 150));
        rows.push(income(n++, on(28), A.savingsEur, EUR, cents((15 - k) * 0.85), [T.interest]));
      }
      if (k === 6) {
        // a trip paid from savings, partly spent straight from the dollar account
        rows.push(
          transfer(n++, on(10), A.savingsUsd, USD, 500, A.card, KZT, 500 * usdRate, {
            comment: "Trip to Istanbul",
          }),
        );
        rows.push(
          expense(n++, on(12), A.card, KZT, 186400, [T.home], {
            payee: "Aviata",
            comment: "Trip to Istanbul",
          }),
        );
        rows.push(
          expense(n++, on(14), A.savingsUsd, USD, 120, [T.cafe], { comment: "Trip to Istanbul" }),
        );
      }
      if (k === 9) {
        // a returned purchase: income in an expense category
        rows.push(
          income(n++, on(23), A.card, KZT, 6480, [T.groceries], {
            merchant: M.magnum,
            payee: "Magnum",
            comment: "Refund",
          }),
        );
      }
    }
    // the dollar savings go on through the last two months and this one, as far as today
    for (let k = 2; k >= 0; k--) {
      const month = addMonths(today, -k).slice(0, 7);
      const usdRate = usdRateAt(k);
      if (`${month}-06` <= today)
        rows.push(transfer(n++, `${month}-06`, A.card, KZT, 500 * usdRate, A.savingsUsd, USD, 500));
      if (`${month}-28` <= today)
        rows.push(
          income(n++, `${month}-28`, A.savingsUsd, USD, cents((15 - k) * 1.35), [T.interest]),
        );
    }
    return rows;
  }

  const budget = (
    date: string,
    tagId: string,
    outcome: number,
    outcomeLock: boolean,
    incomeAmount = 0,
  ): Budget => ({
    changed: at(date),
    user: USER,
    tag: tagId,
    date,
    income: incomeAmount,
    incomeLock: incomeAmount > 0,
    outcome,
    outcomeLock,
    isIncomeForecast: false,
    isOutcomeForecast: false,
  });
  const months = [...new Set([monthStart(addMonths(today, -1)), monthStart(today)])];
  const budgets: Budget[] = months.flatMap((month) => [
    budget(month, T.groceries, 60000, true),
    budget(month, T.cafe, 20000, true),
    budget(month, T.rent, 0, false), // unlocked: the plan comes from the rent reminder's markers
    budget(month, T.salary, 0, false, 650000),
  ]);

  const balanceOf = (a: Account) => ({ ...a, balance: accountBalance(a, transactions) });

  // ZenMoney's company ids for these banks, so the demo shows their logos.
  const KASPI = 15416;
  const HALYK = 15445;
  const FREEDOM = 15492;
  const BINANCE = 15891;

  const accounts: Account[] = [
    account({ id: A.wallet, type: "cash", title: "Cash", instrument: KZT, startBalance: 20000 }),
    account({
      id: A.card,
      type: "ccard",
      title: "Kaspi Gold",
      instrument: KZT,
      company: KASPI,
      syncID: ["4821"],
      startBalance: 1500000,
      enableSMS: true,
    }),
    account({
      id: A.freedomCard,
      type: "ccard",
      title: "Freedom Card",
      instrument: KZT,
      company: FREEDOM,
      syncID: ["7310"],
      startBalance: 134500,
    }),
    account({
      id: A.usdCard,
      type: "ccard",
      title: "Freedom Card · USD",
      instrument: USD,
      company: FREEDOM,
      syncID: ["7310"],
      startBalance: 300,
    }),
    account({
      id: A.businessCard,
      type: "ccard",
      title: "Freedom Business",
      instrument: KZT,
      company: FREEDOM,
      inBalance: false,
      startBalance: 420000,
    }),
    account({
      id: A.usdt,
      type: "emoney",
      title: "Binance",
      instrument: USDT,
      company: BINANCE,
    }),
    account({
      id: A.deposit,
      type: "deposit",
      title: "Kaspi Deposit",
      instrument: KZT,
      company: KASPI,
      inBalance: false,
      savings: true,
      startBalance: 500000,
      capitalization: true,
      percent: 14.5,
      startDate: daysAgo(58),
      endDateOffset: 12,
      endDateOffsetInterval: "month",
      payoffInterval: "month",
      payoffStep: 1,
    }),
    account({
      id: A.depositUsd,
      type: "deposit",
      title: "Kaspi USD Deposit",
      instrument: USD,
      company: KASPI,
      inBalance: false,
      savings: true,
      startBalance: 1200,
      percent: 1,
    }),
    account({
      id: A.savingsUsd,
      type: "checking",
      title: "Halyk USD Savings",
      instrument: USD,
      company: HALYK,
      inBalance: false,
      savings: true,
    }),
    account({
      id: A.savingsEur,
      type: "cash",
      title: "Euro Cash",
      instrument: EUR,
      // cash kept with a bank on file still shows the cash glyph, not the bank's logo
      company: HALYK,
      inBalance: false,
      savings: true,
    }),
    account({
      id: A.loan,
      type: "loan",
      title: "Renovation Loan",
      instrument: KZT,
      company: HALYK,
      inBalance: false,
      startBalance: 600000,
      capitalization: true,
      percent: 17.5,
      startDate: daysAgo(200),
      endDateOffset: 12,
      endDateOffsetInterval: "month",
      payoffInterval: "month",
      payoffStep: 1,
    }),
    account({
      id: A.oldLoan,
      type: "loan",
      title: "Kaspi Red · iPhone",
      instrument: KZT,
      company: KASPI,
      inBalance: false,
      archive: true,
      startBalance: 120000,
      capitalization: true,
      percent: 0,
      startDate: daysAgo(380),
      endDateOffset: 3,
      endDateOffsetInterval: "month",
      payoffInterval: "month",
      payoffStep: 1,
    }),
    account({
      id: A.oldCard,
      type: "ccard",
      title: "Halyk Bonus",
      instrument: KZT,
      company: HALYK,
      syncID: ["1187"],
      archive: true,
      startBalance: 35000,
    }),
    // the single system debt account; its instrument is the user's main currency
    account({ id: A.debt, type: "debt", title: "Debts", instrument: KZT, inBalance: false }),
    account({
      id: A.service,
      type: "cash",
      title: "App data",
      instrument: KZT,
      inBalance: false,
    }),
  ].map(balanceOf);

  const company = (id: number, title: string, fullTitle: string | null, www: string): Company => ({
    id,
    changed: changedAt,
    title,
    fullTitle,
    www,
    country: 1,
    countryCode: "KZ",
    deleted: false,
  });

  const rateChanged = at(daysAgo(1));
  return {
    serverTimestamp: at(today),
    instrument: [
      {
        id: USD,
        changed: rateChanged,
        title: "US Dollar",
        shortTitle: "USD",
        symbol: "$",
        rate: 80.5,
      },
      {
        id: RUB,
        changed: rateChanged,
        title: "Russian Ruble",
        shortTitle: "RUB",
        symbol: "₽",
        rate: 1,
      },
      { id: EUR, changed: rateChanged, title: "Euro", shortTitle: "EUR", symbol: "€", rate: 87.4 },
      // Synthetic quotes for currencies the demo has no accounts in, using ISO numeric ids.
      {
        id: 156,
        changed: rateChanged,
        title: "Chinese Yuan",
        shortTitle: "CNY",
        symbol: "¥",
        rate: 11.2,
      },
      {
        id: 826,
        changed: rateChanged,
        title: "British Pound",
        shortTitle: "GBP",
        symbol: "£",
        rate: 102.3,
      },
      {
        id: 417,
        changed: rateChanged,
        title: "Kyrgyzstani Som",
        shortTitle: "KGS",
        symbol: "KGS",
        rate: 0.92,
      },
      {
        id: 860,
        changed: rateChanged,
        title: "Uzbekistani Sum",
        shortTitle: "UZS",
        symbol: "UZS",
        rate: 0.0063,
      },
      {
        id: 949,
        changed: rateChanged,
        title: "Turkish Lira",
        shortTitle: "TRY",
        symbol: "₺",
        rate: 1.9,
      },
      {
        id: KZT,
        changed: rateChanged,
        title: "Kazakhstani Tenge",
        shortTitle: "KZT",
        symbol: "₸",
        rate: 0.1777,
      },
      {
        id: USDT,
        changed: rateChanged,
        title: "Tether",
        shortTitle: "USDT",
        symbol: "₮",
        rate: 80.3,
      },
    ],
    country: [
      { id: 1, title: "Kazakhstan", currency: KZT, domain: "kz" },
      { id: 2, title: "Russia", currency: RUB, domain: null },
    ],
    company: [
      company(KASPI, "Kaspi.kz", "Kaspi Bank JSC", "kaspi.kz"),
      company(HALYK, "Halyk Bank", "Halyk Bank of Kazakhstan JSC", "halykbank.kz"),
      company(FREEDOM, "Freedom Bank", "Freedom Bank Kazakhstan JSC", "bankffin.kz"),
      // an exchange, not a Kazakh bank
      { ...company(BINANCE, "Binance", null, "binance.com"), country: null, countryCode: null },
    ],
    user: [
      {
        id: USER,
        changed: changedAt,
        login: null,
        email: "demo@example.com",
        currency: KZT,
        parent: null,
        country: 1,
        countryCode: "KZ",
        monthStartDay: 1,
        isForecastEnabled: true,
        planBalanceMode: "excludeOpeningBalance",
        planSettings: '["includeOpeningBalance"]',
        paidTill: at(addMonths(today, 6)),
        subscription: "1MonthSubscription",
        subscriptionRenewalDate: null,
      },
    ],
    account: accounts,
    tag: [
      // Home, Food, Transport and Side income are split into subcategories; Salary, Health,
      // Leisure and Gifts are not, so the breakdowns show both kinds. Restaurants, Coffee, Taxi,
      // Leisure and Shopping are optional spending; the rest are required.
      tag(T.food, "Food", null, { icon: "1008_lunch", color: 0xffe0a13a }),
      tag(T.groceries, "Groceries", T.food, { icon: "1001_bunch_ingredients" }),
      tag(T.cafe, "Restaurants", T.food, { icon: "1006_pizza", required: false }),
      tag(T.coffee, "Coffee", T.food, { icon: "1016_coffee_cup", required: false }),
      tag(T.transport, "Transport", null, { icon: "3010_bus", color: 0xff9b7fe6 }),
      tag(T.taxi, "Taxi", T.transport, { icon: "3004_taxi", required: false }),
      tag(T.fuel, "Fuel", T.transport, { icon: "3505_gasoline" }),
      tag(T.home, "Home", null, { icon: "5401_exterior", color: 0xffe57373 }),
      tag(T.rent, "Rent", T.home, { icon: "3504_hotel" }),
      tag(T.utilities, "Utilities", T.home, { icon: "5507_lamp" }),
      tag(T.household, "Household", T.home, { icon: "5511_washing_machine" }),
      tag(T.health, "Health", null, { icon: "6502_pill", color: 0xff4db6ac }),
      tag(T.leisure, "Leisure", null, {
        icon: "2003_film_reel",
        color: 0xfff06292,
        required: false,
      }),
      tag(T.salary, "Salary", null, { icon: "9013_portfolio", color: 0xff4cc38a, income: true }),
      tag(T.sideIncome, "Side income", null, {
        icon: "9002_money_bag",
        color: 0xff5da9e9,
        income: true,
      }),
      tag(T.freelance, "Freelance", T.sideIncome, { icon: "5505_laptop", income: true }),
      tag(T.interest, "Interest", T.sideIncome, { icon: "9014_percentage", income: true }),
      tag(T.shopping, "Shopping", null, {
        icon: "5006_shopping",
        color: 0xff6fa8dc,
        required: false,
      }),
      tag(T.sport, "Sport", null, { icon: "2506_fitness", color: 0xff81c784 }),
      tag(T.gifts, "Gifts", null),
    ],
    merchant: (
      [
        [M.magnum, "Magnum", 5411],
        [M.small, "Small", 5411],
        [M.coffeeBoom, "Coffee Boom", 5814],
        [M.wolt, "Wolt", 5812],
        [M.yandexGo, "Yandex Go", 4121],
        [M.helios, "Helios", 5541],
        [M.europharma, "Europharma", 5912],
        [M.alseco, "Alseco", 4900],
        [M.kinopark, "Kinopark", 7832],
        [M.technodom, "Technodom", 5732],
        [M.kaspiShop, "Kaspi Shop", 5399],
        [M.invictus, "Invictus Fitness", 7997],
        [M.arman, "Arman", null],
      ] as const
    ).map(([id, title, mcc]) => ({ id, changed: changedAt, user: USER, title, mcc })),
    budget: budgets,
    reminder: reminders,
    reminderMarker: markers,
    transaction: transactions,
    // a real full sync carries no tombstones; one is included so the demo exercises them
    deletion: [{ id: M.deletedShop, object: "merchant", user: USER, stamp: at(daysAgo(2)) }],
  };
}
