import type { Ledger } from "#/hooks/use-ledger.ts";
import { movementOf, originalAmount, shownAmount } from "#/lib/ledger.ts";
import { foldPayee } from "#/lib/merchant-usage.ts";
import { isoDate } from "#/lib/month.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

/** An entry is a habit from this many times on. */
const TIMES = 2;
const HALF_LIFE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The expenses or incomes the reader keeps entering alike (same account, amount, categories, payee
 * and comment), most habitual first, each as its latest row. With `units` only those of that amount.
 * A purchase in another currency is left out: its charge would repeat an old rate.
 */
export function repeatableEntries(
  history: readonly Transaction[],
  ledger: Ledger,
  { kind, units, today }: { kind: "expense" | "income"; units: number | null; today: Date },
  limit: number,
): Transaction[] {
  const through = isoDate(today);
  const groups = new Map<string, { latest: Transaction; times: number; score: number }>();
  for (const t of history) {
    if (t.deleted || t.date > through || movementOf(t, ledger.accountsById) !== kind) continue;
    const id = kind === "income" ? t.incomeAccount : t.outcomeAccount;
    const account = ledger.accountsById.get(id ?? "");
    if (!account || account.archive || originalAmount(t, kind)) continue;
    const paid = shownAmount(t, kind);
    if (units !== null && paid.units !== units) continue;
    const payee = t.merchant ?? foldPayee(t.payee);
    // nothing to tell it by
    if (!payee && !t.tag?.length) continue;
    if (t.tag?.some((tag) => ledger.tagsById.get(tag)?.archive)) continue;

    const key = JSON.stringify([id, paid.units, t.tag, payee, t.comment ?? ""]);
    const group = groups.get(key) ?? { latest: t, times: 0, score: 0 };
    const age = (today.getTime() - Date.parse(t.date)) / DAY_MS;
    groups.set(key, {
      latest: t.date > group.latest.date ? t : group.latest,
      times: group.times + 1,
      score: group.score + 0.5 ** (Math.max(0, age) / HALF_LIFE_DAYS),
    });
  }
  return [...groups.values()]
    .filter((group) => group.times >= TIMES)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((group) => group.latest);
}
