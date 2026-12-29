// A made-up bank plugin. It uses only what the host gives a plugin: the `ZenMoney` global and
// the two error classes.
import { day } from "../../common/dates.ts";

declare const ZenMoney: {
  getData: (name: string, fallback?: unknown) => any;
  setData: (name: string, value: unknown) => void;
  saveData: () => void;
  readLine: (message: string, options?: { inputType?: string }) => Promise<string | null>;
  alert: (message: string) => Promise<void>;
};
declare const InvalidPreferencesError: new (message: string) => Error;
declare const TemporaryError: new (message: string) => Error;

interface Options {
  preferences: Record<string, unknown>;
  fromDate: Date;
  isFirstRun: boolean;
}

const own = (id: string | null, account: string, sum: number | null, invoice: unknown = null) => ({
  id,
  account: { id: account },
  invoice,
  sum,
  fee: 0,
});

export async function scrape({ preferences, fromDate, isFirstRun }: Options): Promise<unknown> {
  if (preferences.login !== "alice" || preferences.password !== "secret") {
    throw new InvalidPreferencesError("wrong login or password");
  }
  if (preferences.startDate !== undefined) {throw new Error("startDate must not reach the plugin");}
  if (!(fromDate instanceof Date) || Number.isNaN(fromDate.getTime())) {
    throw new Error("fromDate must be a Date");
  }
  if (!ZenMoney.getData("session")) {
    const code = await ZenMoney.readLine("Enter the SMS code", { inputType: "number" });
    if (code !== "1234") {throw new TemporaryError("wrong SMS code");}
    ZenMoney.setData("session", { token: "fake-session", firstRun: isFirstRun });
    ZenMoney.saveData();
    await ZenMoney.alert("Signed in");
  }
  const instrument = preferences.currency;
  ZenMoney.setData("runs", ZenMoney.getData("runs", 0) + 1);
  // The taxi is held on the first run and settles, for more, on the second.
  const settled = ZenMoney.getData("runs") > 1;
  return {
    accounts: [
      {
        id: "c1",
        type: "ccard",
        title: "Gold card",
        instrument,
        syncIds: ["4400 4302 1234 5678"],
        balance: 9010.5,
        creditLimit: 0,
      },
      {
        id: "a2",
        type: "checking",
        title: "Current account",
        instrument,
        syncIds: ["KZ00123456789"],
        balance: 500,
      },
    ],
    transactions: [
      {
        hold: false,
        date: day(2),
        comment: null,
        movements: [own("op1", "c1", 10_000)],
        merchant: { fullTitle: "Employer LLP", mcc: null, location: null },
      },
      {
        hold: false,
        date: day(3),
        comment: "lunch",
        movements: [own("op2", "c1", -989.5, { sum: -2, instrument: "USD" })],
        merchant: {
          title: "Cafe",
          city: "Almaty",
          country: "KZ",
          mcc: 5812,
          location: { latitude: 43.25, longitude: 76.95 },
        },
      },
      {
        hold: false,
        date: day(4),
        comment: null,
        movements: [own("op3", "c1", -500), own("op4", "a2", 500)],
        merchant: null,
      },
      {
        hold: !settled,
        date: day(5),
        comment: null,
        movements: [own("op5", "c1", settled ? -150 : -100)],
        merchant: { fullTitle: "Taxi", mcc: 4121, location: null },
      },
      { hold: null, date: day(6), comment: null, movements: [own(null, "c1", -50)], merchant: null },
      // To someone else's account, known only by its data: our side alone is kept.
      {
        hold: false,
        date: day(7),
        comment: null,
        movements: [
          own("op7", "c1", -30),
          {
            id: null,
            account: { type: "ccard", instrument, syncIds: ["9999"] },
            invoice: null,
            sum: 30,
            fee: 0,
          },
        ],
        merchant: null,
      },
      // No amount on our side, only what was charged abroad: it cannot be imported.
      {
        hold: false,
        date: day(8),
        comment: null,
        movements: [own("op8", "c1", null, { sum: -1, instrument: "USD" })],
        merchant: null,
      },
    ],
  };
}
