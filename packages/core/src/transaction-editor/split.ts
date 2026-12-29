import { fromUnits, shareOf, toUnits } from "#/lib/money.ts";
import type { Units } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Splitting one expense or income into parts with their own category, as ZenMoney's app does
// for a receipt: the original row keeps what the other parts leave, and each part becomes a new
// row on the same account, date, payee and receipt, marked with the `split` source ZenMoney
// uses for them.

export interface SplitPart {
  readonly amount: Units;
  /** Tag id, or '' for none. */
  readonly category: string;
  readonly comment: string;
}

export type SplitProblem = "amount-not-positive" | "exceeds-total";

export type SplitResult =
  | { readonly ok: true; readonly rows: Array<Transaction> }
  | { readonly ok: false; readonly problem: SplitProblem; readonly part: number };

/** Only an expense or income has one amount to share out. */
export const canSplit = (t: Transaction): boolean =>
  t.incomeAccount === t.outcomeAccount && t.income > 0 !== t.outcome > 0;

/** The original's own amount, in units: what it held before any part was taken. */
export const splitTotal = (t: Transaction): Units => toUnits(t.outcome > 0 ? t.outcome : t.income);

/**
 * `first` is what stays on the original when `parts` leave a positive remainder (its category and
 * comment replace the original's); `parts` become new rows. When two or more `parts` add up to the
 * exact total (for example every item on a receipt was assigned to a part), the first part stays on
 * the original and the rest become new rows. Original-currency amounts are shared in proportion,
 * the kept row taking what rounding leaves, so the rows add up to the original.
 */
export function splitTransaction(
  original: Transaction,
  first: Omit<SplitPart, "amount">,
  parts: ReadonlyArray<SplitPart>,
  context: { readonly now?: number; readonly id?: () => string } = {},
): SplitResult {
  const total = splitTotal(original);
  const expense = original.outcome > 0;
  let taken = 0;
  for (const [index, part] of parts.entries()) {
    if (part.amount <= 0) {
      return { ok: false, problem: "amount-not-positive", part: index + 1 };
    }
    taken += part.amount;
  }
  const remainder = total - taken;
  if (remainder < 0 || (remainder === 0 && parts.length < 2)) {
    return { ok: false, problem: "exceeds-total", part: 0 };
  }

  const now = context.now ?? Math.floor(Date.now() / 1000);
  const newId = context.id ?? (() => crypto.randomUUID());
  const op = expense ? original.opOutcome : original.opIncome;
  const opUnits = op === null ? null : toUnits(op);
  let opTaken = 0;

  const row = (
    base: Transaction,
    amount: Units,
    part: Omit<SplitPart, "amount">,
    opPart: Units | null,
  ): Transaction => ({
    ...base,
    income: expense ? 0 : fromUnits(amount),
    outcome: expense ? fromUnits(amount) : 0,
    tag: part.category ? [part.category] : null,
    comment: part.comment.trim() || null,
    ...(expense
      ? { opOutcome: opPart === null ? null : fromUnits(opPart) }
      : { opIncome: opPart === null ? null : fromUnits(opPart) }),
  });

  // When every unit is distributed across 2+ parts, the first part keeps the original row so bank
  // ids and the planned operation stay intact, and the rest become the split rows.
  const [firstPart, ...restParts] = parts;
  const exact = remainder === 0 && firstPart !== undefined;
  const keptPart = exact ? firstPart : { ...first, amount: remainder };
  const extraParts = exact ? restParts : parts;

  const created = extraParts.map((part) => {
    const opPart = opUnits === null ? null : shareOf(opUnits, part.amount, total);
    if (opPart !== null) {
      opTaken += opPart;
    }
    return row(
      {
        ...original,
        id: newId(),
        created: now,
        changed: now,
        source: "split",
        // the bank's ids and the planned operation belong to the original row only
        incomeBankID: null,
        outcomeBankID: null,
        reminderMarker: null,
        hold: null,
        viewed: true,
      },
      part.amount,
      part,
      opPart,
    );
  });
  const kept = row(
    original,
    keptPart.amount,
    keptPart,
    opUnits === null ? null : opUnits - opTaken,
  );
  return { ok: true, rows: [kept, ...created] };
}
