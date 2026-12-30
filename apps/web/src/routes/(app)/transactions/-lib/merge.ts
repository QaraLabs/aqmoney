import { fromUnits, toUnits } from "@aqmoney/core/lib/money.ts";
import type { Units } from "@aqmoney/core/lib/money.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

// Merging expenses and income on one account into one transaction: a purchase and the change
// paid back to the card, or a bill the bank posted in pieces. The amounts net out (an expense of
// 3 000 and income of 120 make an expense of 2 880). The largest row on the side that wins is
// kept, so the merged row keeps the main purchase's category, payee, date and bank ids; what it
// lacks (a category, a payee, a receipt) comes from the others in the order given. The others are
// deleted.

export type MergeProblem = "not-income-or-expense" | "different-accounts" | "nets-to-zero";

export type MergeResult =
  | {
      readonly ok: true;
      readonly kind: "expense" | "income";
      /** The kept row, with the merged amount. */
      readonly merged: Transaction;
      /** The kept row first, then the others marked deleted: what to save. */
      readonly rows: Array<Transaction>;
    }
  | { readonly ok: false; readonly problem: MergeProblem };

/** An expense's amount is negative, income's positive. */
const signed = (t: Transaction): Units => toUnits(t.income) - toUnits(t.outcome);

/** The original-currency amount, signed as `signed`, or null when the row has none. */
function signedOriginal(t: Transaction): { units: Units; instrument: number } | null {
  if (t.opOutcome !== null && t.opOutcome > 0 && t.opOutcomeInstrument !== null) {
    return { units: -toUnits(t.opOutcome), instrument: t.opOutcomeInstrument };
  }
  if (t.opIncome !== null && t.opIncome > 0 && t.opIncomeInstrument !== null) {
    return { units: toUnits(t.opIncome), instrument: t.opIncomeInstrument };
  }
  return null;
}

/** `rows` in the order the reader sees them; at least two. */
export function mergeTransactions(rows: ReadonlyArray<Transaction>): MergeResult {
  const [first] = rows;
  if (first === undefined || rows.length < 2) {
    throw new Error("Merging takes two or more rows");
  }
  // income or expense only: one account on both legs; a transfer or debt has two
  if (rows.some((t) => t.incomeAccount !== t.outcomeAccount || t.incomeAccount === null)) {
    return { ok: false, problem: "not-income-or-expense" };
  }
  if (rows.some((t) => t.incomeAccount !== first.incomeAccount)) {
    return { ok: false, problem: "different-accounts" };
  }

  const total = rows.reduce((sum, t) => sum + signed(t), 0);
  if (total === 0) {
    return { ok: false, problem: "nets-to-zero" };
  }
  const kind = total < 0 ? "expense" : "income";

  // the largest on the winning side; the first of equals
  const kept = rows.reduce((best, t) =>
    Math.sign(signed(t)) === Math.sign(total) &&
    (Math.sign(signed(best)) !== Math.sign(total) || Math.abs(signed(t)) > Math.abs(signed(best)))
      ? t
      : best,
  );
  const ordered = [kept, ...rows.filter((t) => t !== kept)];
  const known = <K extends "tag" | "comment" | "qrCode">(key: K) =>
    ordered.map((t) => t[key]).find((value) => value !== null) ?? null;
  // the payee is a merchant or a name; both come from the same row
  const payer = ordered.find((t) => t.merchant !== null || t.payee !== null) ?? kept;

  // the original currency survives only when every row was paid in the same one
  const originals = rows.map(signedOriginal);
  const sameOriginal = originals.every(
    (o) => o !== null && o.instrument === originals[0]?.instrument,
  );
  const opTotal = sameOriginal ? originals.reduce((sum, o) => sum + (o?.units ?? 0), 0) : 0;
  const op =
    sameOriginal && Math.sign(opTotal) === Math.sign(total)
      ? { amount: fromUnits(Math.abs(opTotal)), instrument: originals[0]?.instrument ?? null }
      : null;

  const amount = fromUnits(Math.abs(total));
  const merged: Transaction = {
    ...kept,
    income: kind === "income" ? amount : 0,
    outcome: kind === "expense" ? amount : 0,
    tag: known("tag"),
    merchant: payer.merchant,
    payee: payer.payee,
    comment: known("comment"),
    qrCode: known("qrCode"),
    opIncome: kind === "income" && op ? op.amount : null,
    opIncomeInstrument: kind === "income" && op ? op.instrument : null,
    opOutcome: kind === "expense" && op ? op.amount : null,
    opOutcomeInstrument: kind === "expense" && op ? op.instrument : null,
  };
  return {
    ok: true,
    kind,
    merged,
    rows: [merged, ...rows.flatMap((t) => (t !== kept ? [{ ...t, deleted: true }] : []))],
  };
}
