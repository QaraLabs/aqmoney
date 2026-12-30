import { money } from "#/components/charts/chart-theme.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { WaterfallKind } from "../-lib/view.ts";
import type { ChangeKind } from "../-lib/wealth.ts";

// How the two staircases and the figures under them name and paint what moved net worth and the savings:
// earned money and interest green, spending in ink, the exchange rate and money put into savings blue.

/** The page's three wide charts are one height. */
export const WORTH_HEIGHT = 340;

export const changePaint: Record<ChangeKind, string> = {
  income: money.income,
  expenses: "var(--chart-3)",
  interest: money.income,
  archived: "var(--chart-2)",
  "exchange-rate": money.transfer,
};

export const changeTone = (kind: ChangeKind, value: Money) =>
  kind === "exchange-rate" || value.units <= 0 ? "plain" : "income";

export const changeLabel: Record<ChangeKind, () => string> = {
  income: m.overview_income,
  expenses: m.overview_expenses,
  interest: m.savings_bucket_interest,
  archived: m.savings_bucket_archived,
  "exchange-rate": m.worth_rates,
};

export const bucketPaint: Record<WaterfallKind, string> = {
  contributions: money.transfer,
  withdrawals: "var(--chart-2)",
  interest: money.income,
  expenses: "var(--chart-2)",
  "other-income": money.income,
  archived: "var(--chart-2)",
  "exchange-rate": money.transfer,
};

export const bucketTone = (kind: WaterfallKind, value: Money) =>
  kind === "exchange-rate" || value.units < 0
    ? "plain"
    : kind === "contributions"
      ? "transfer"
      : "income";

export const bucketLabel: Record<WaterfallKind, () => string> = {
  contributions: m.savings_bucket_contributions,
  withdrawals: m.savings_bucket_withdrawals,
  interest: m.savings_bucket_interest,
  expenses: m.savings_bucket_expenses,
  "other-income": m.savings_bucket_other_income,
  archived: m.savings_bucket_archived,
  "exchange-rate": m.savings_bucket_exchange_rate,
};
