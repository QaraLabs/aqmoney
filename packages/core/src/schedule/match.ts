import type { Ledger } from "#/hooks/use-ledger.ts";
import { transactionKind } from "#/lib/money.ts";
import { dayNumber } from "#/lib/rates.ts";
import { canLinkToPlan } from "#/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Which recorded transaction a planned operation turned out to be.

/** What the operation moves, on the side that pays when there are two. */
const sumOf = (o: ReminderMarker | Transaction) =>
  o.outcome > 0
    ? { amount: o.outcome, instrument: o.outcomeInstrument, account: o.outcomeAccount }
    : { amount: o.income, instrument: o.incomeInstrument, account: o.incomeAccount };

/** A payment more than this many days from its plan says nothing by its date. */
const NEAR_DAYS = 14;
/** The least a transaction must have in common with the plan to be offered first. */
const LIKELY = 5;
const LIKELY_SHOWN = 3;

/** How much a transaction has in common with the plan, from 0 to 11: the amount, the day and the payee say the most. */
function likeness(marker: ReminderMarker, t: Transaction): number {
  const planned = sumOf(marker);
  const real = sumOf(t);
  const days = Math.abs(dayNumber(t.date) - dayNumber(marker.date));
  const off =
    planned.instrument === real.instrument
      ? Math.abs(real.amount - planned.amount) / Math.max(real.amount, planned.amount)
      : 1;
  const payee =
    (marker.merchant !== null && marker.merchant === t.merchant) ||
    (marker.payee !== null && marker.payee === t.payee);
  return (
    3 * Math.max(0, 1 - 2 * off) +
    3 * Math.max(0, 1 - days / NEAR_DAYS) +
    (payee ? 3 : 0) +
    (planned.account === real.account ? 1 : 0) +
    (marker.tag?.[0] !== undefined && marker.tag[0] === t.tag?.[0] ? 1 : 0)
  );
}

export interface LinkCandidates {
  /** The few it most looks like, the best first. */
  readonly likely: ReadonlyArray<Transaction>;
  /** Every other one of its kind, in the order they came. */
  readonly others: ReadonlyArray<Transaction>;
}

/** The transactions a planned operation can be linked with. */
export function linkCandidates(
  marker: ReminderMarker,
  transactions: ReadonlyArray<Transaction>,
  { accountsById }: Pick<Ledger, "accountsById">,
): LinkCandidates {
  const kind = transactionKind(marker, accountsById);
  const free = transactions.filter(
    (t) => canLinkToPlan(t) && transactionKind(t, accountsById) === kind,
  );
  const likely = free
    .flatMap((t) => {
      const score = likeness(marker, t);
      return score >= LIKELY ? [{ t, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, LIKELY_SHOWN)
    .map(({ t }) => t);
  return { likely, others: free.filter((t) => !likely.includes(t)) };
}
