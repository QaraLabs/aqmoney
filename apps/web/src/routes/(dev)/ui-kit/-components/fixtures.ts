import { money } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, InstrumentId, Money } from "@aqmoney/core/lib/money.ts";

// Synthetic data for the design system page. Every figure is invented; none comes from a real
// account. Category colours stand in for the ones ZenMoney stores per category.

export const KZT: InstrumentId = 10_543;
export const USD: InstrumentId = 1;
export const RUB: InstrumentId = 2;
// USDT is not an ISO currency; ZenMoney gives it its own instrument.
export const USDT: InstrumentId = 90_001;

const currencies = new Map<InstrumentId, CurrencyInfo>([
  [KZT, { shortTitle: "KZT" }],
  [USD, { shortTitle: "USD" }],
  [RUB, { shortTitle: "RUB" }],
  [USDT, { shortTitle: "USDT" }],
]);

export function currencyOf(value: Money): CurrencyInfo {
  return currencies.get(value.instrument) ?? { shortTitle: "XXX" };
}

export const categories = [
  { value: "household", label: "Household", color: "#4cc38a" },
  { value: "groceries", label: "Groceries", color: "#e9b949" },
  { value: "restaurants", label: "Restaurants", color: "#f2875f" },
  { value: "transport", label: "Transport", color: "#a78bfa" },
  { value: "travel", label: "Travel", color: "#6fa8dc" },
  { value: "health", label: "Health", color: "#f2685f" },
] as const;

export const accounts = [
  { value: "kaspi", label: "Kaspi Gold", balance: money(48_210.5, KZT) },
  { value: "halyk", label: "Halyk", balance: money(13_075.4, KZT) },
  { value: "cash", label: "Cash", balance: money(21_500, KZT) },
  { value: "wallet", label: "Crypto wallet", balance: money(312.08, USDT) },
  { value: "deposit", label: "Term deposit", balance: money(2_450_000, KZT) },
] as const;

export const payees = [
  { value: "green-market", label: "Green Market" },
  { value: "city-bus", label: "City bus" },
  { value: "corner-cafe", label: "Corner Café" },
  { value: "home-depot", label: "Home & Garden" },
] as const;

export const transactions = [
  {
    id: "t1",
    category: categories[0],
    title: "Household",
    detail: "Kaspi Gold · Home & Garden",
    amount: money(18_640, KZT),
    tone: "plain",
  },
  {
    id: "t2",
    category: null,
    title: "Halyk → Kaspi Gold",
    detail: "Transfer",
    amount: money(12_000, KZT),
    tone: "transfer",
  },
  {
    id: "t3",
    category: categories[1],
    title: "Groceries",
    detail: "Kaspi Gold · Green Market",
    amount: money(9384.5, KZT),
    tone: "plain",
  },
  {
    id: "t4",
    category: null,
    title: "Salary",
    detail: "Halyk · Northwind",
    amount: money(412_000, KZT),
    tone: "income",
  },
] as const;
