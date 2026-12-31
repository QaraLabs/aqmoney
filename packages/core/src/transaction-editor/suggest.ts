import type { Ledger } from "#/hooks/use-ledger.ts";
import { movementOf, originalAmount, shownAmount } from "#/lib/ledger.ts";
import { foldPayee } from "#/lib/merchant-usage.ts";
import { isoDate } from "#/lib/month.ts";
import { convert } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { payeeValue } from "./draft.ts";

// The categories and payees the editor offers before the reader looks for one, as ZenMoney's app
// does: the ones this reader uses most, re-ranked while they type. Each past expense (or income)
// votes for its category and its payee; a vote fades with age and counts more the closer its amount
// is to the one typed. Once a payee is chosen or typed, the categories its past rows (or those of
// payees that read like it) were filed under come first, the same payee ahead of a similar one, and
// the rest follow by the votes above. With no payee to go by, an amount that repeats to the last
// unit on the same account is a routine (the same bus fare, the same subscription): its category
// and payee lead, however many unrelated rows the votes would put before them. Ranking only: the
// reader still picks.

/** How long a vote takes to fade to half: a habit from last season still counts, a year-old one less. */
const HALF_LIFE_DAYS = 90;
/** How far apart two amounts may be and still look alike: about ×1.5 either way keeps half the weight. */
const AMOUNT_SPREAD = 0.4;
/** A vote for an amount unlike the typed one keeps this much, so the usual categories stay in reach. */
const AMOUNT_FLOOR = 0.15;
/** Without a category, a row whose amount is less alike than this (~×2 either way) is no evidence for a payee. */
const MIN_AMOUNT_LIKENESS = 0.25;
/** Minimum recency/amount evidence needed to proactively suggest a payee once a category is chosen. */
const MIN_CATEGORY_EVIDENCE = 0.25;
/** Stronger evidence needed to proactively suggest a payee from an amount alone (outside a routine). */
const MIN_AMOUNT_EVIDENCE = 0.6;
/** What a row paid to the same payee as the typed one counts for, against one paid to a payee that only reads like it. */
const SAME_PAYEE_EVIDENCE = 3;
/** With a category chosen, a row of another category keeps this much of its vote when ranking places. */
const OTHER_CATEGORY_SHARE = 0.001;
const ACCOUNT_WEIGHT = 2;
/** The same amount on the same account is a routine from this many times on. */
const ROUTINE_TIMES = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

interface HistoryContext {
  readonly kind: "expense" | "income" | "debt";
  readonly account?: string;
  /** What has been typed, once it reads as a positive amount. */
  readonly amount: Money | null;
  readonly today: Date;
}

export interface SuggestionContext extends HistoryContext {
  /** The editor's payee value: `merchant:<id>`, `payee:<text>` or ''. */
  readonly payee: string;
}

export interface SuggestedPayee {
  /** Editor payee value: `merchant:<id>` or `payee:<text>`. */
  readonly value: string;
  /** Display name of the payee. */
  readonly label: string;
}

export interface PayeeSuggestionContext {
  readonly kind: "expense" | "income";
  /** Primary selected category id, if any. */
  readonly category?: string;
  readonly account?: string;
  /** What has been typed, once it reads as a positive amount. */
  readonly amount: Money | null;
  readonly today: Date;
}

/**
 * Up to `limit` category ids for a new expense or income, most likely first, from `history` (newest
 * first or in any order). Only categories the editor offers for the kind count: open and shown on
 * that side.
 */
export function suggestCategories(
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  context: SuggestionContext,
  limit: number,
): Array<string> {
  const { kind, payee, today } = context;
  const merchant = payee.startsWith("merchant:")
    ? ledger.merchantsById.get(payee.slice("merchant:".length))
    : undefined;
  const payeeText = foldPayee(
    merchant?.title ?? (payee.startsWith("payee:") ? payee.slice("payee:".length) : ""),
  );
  const through = isoDate(today);
  const scores = new Map<string, number>();
  const evidence = new Map<string, number>();
  const exact = new Map<string, number>();

  for (const t of history) {
    const category = t.tag?.[0];
    if (!category || t.deleted || t.date > through) {
      continue;
    }
    const tag = ledger.tagsById.get(category);
    if (!tag || tag.archive || !(kind === "income" ? tag.showIncome : tag.showOutcome)) {
      continue;
    }
    if (movementOf(t, ledger.accountsById) !== kind) {
      continue;
    }

    const score = historyWeight(t, ledger, context);
    const historicalName = t.merchant ? ledger.merchantsById.get(t.merchant)?.title : undefined;
    const fit =
      merchant && t.merchant === merchant.id
        ? 2
        : payeeText
          ? Math.max(
              ...[historicalName, t.payee, t.originalPayee].map((text) =>
                payeeFit(payeeText, foldPayee(text)),
              ),
            )
          : 0;
    if (fit > 0) {
      evidence.set(
        category,
        (evidence.get(category) ?? 0) + score * (fit === 2 ? SAME_PAYEE_EVIDENCE : 1),
      );
    }
    scores.set(category, (scores.get(category) ?? 0) + score);
    if (isSameEntry(t, ledger, context)) {
      exact.set(category, (exact.get(category) ?? 0) + 1);
    }
  }

  // what is known of the payee says more than the amount
  const routine = evidence.size === 0 ? routineOf(exact) : undefined;
  return [...scores]
    .sort(
      (a, b) =>
        Number(b[0] === routine) - Number(a[0] === routine) ||
        (evidence.get(b[0]) ?? 0) - (evidence.get(a[0]) ?? 0) ||
        b[1] - a[1],
    )
    .slice(0, limit)
    .map(([id]) => id);
}

/** The category most of the same entries went to: at least two of them, and more than all the others. */
function routineOf(exact: ReadonlyMap<string, number>): string | undefined {
  const total = [...exact.values()].reduce((sum, times) => sum + times, 0);
  return [...exact].find(([, times]) => times >= ROUTINE_TIMES && times * 2 > total)?.[0];
}

/**
 * The same account and the same amount to the last unit, in the currency it was paid in. Never
 * through a conversion: two amounts that only meet at today's rate are not the same entry.
 */
function isSameEntry(t: Transaction, ledger: Ledger, { amount, account }: HistoryContext): boolean {
  if (!amount || !account) {
    return false;
  }
  if (t.outcomeAccount !== account && t.incomeAccount !== account) {
    return false;
  }
  const movement = movementOf(t, ledger.accountsById);
  const paid = originalAmount(t, movement) ?? shownAmount(t, movement);
  return paid.instrument === amount.instrument && paid.units === amount.units;
}

/**
 * The categories offered beside the whole list: the likeliest (`ranked`), up to `limit`, with every
 * chosen one among them. A chosen one already offered keeps its place, so a press never moves it.
 */
export function offeredCategories(
  ranked: ReadonlyArray<string>,
  chosen: ReadonlyArray<string>,
  limit: number,
): Array<string> {
  const top = ranked.slice(0, limit);
  const offered = [...chosen.filter((id) => !top.includes(id)), ...top];
  let extra = offered.length - Math.max(limit, chosen.length);
  return offered
    .reverse()
    .filter((id) => chosen.includes(id) || extra-- <= 0)
    .reverse();
}

/**
 * How a typed payee reads against a past one, both folded: 2 the same, 1 related, 0 not. Related is a
 * start the reader is still typing ("mag"), one text opening the other at a word ("magnum" and
 * "magnum cash carry"), or the same first word of three letters or more.
 */
export function payeeFit(typed: string, text: string): 0 | 1 | 2 {
  if (!typed || !text) {
    return 0;
  }
  if (typed === text) {
    return 2;
  }
  if (typed.length >= 2 && text.startsWith(typed)) {
    return 1;
  }
  if (typed.startsWith(`${text} `) || text.startsWith(`${typed} `)) {
    return 1;
  }
  const first = typed.split(" ", 1)[0] ?? "";
  return first.length >= 3 && first === text.split(" ", 1)[0] ? 1 : 0;
}

/**
 * Up to `limit` likely payees for an expense or income once a category or amount has been entered,
 * most likely first. Returns empty with neither entered, or when history is empty or too weak, so
 * the editor does not make noisy guesses.
 *
 * When a category is chosen, only rows filed under it count, ranked by recency, amount likeness,
 * frequency, and same account. With only an amount entered, rows must have a genuinely similar
 * amount (no floor), and a repeating exact entry on the same account leads. Plain payee texts
 * without a merchant record count too, folding by name and keeping the most recent spelling.
 */
export function suggestPayees(
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  context: PayeeSuggestionContext,
  limit: number,
): Array<SuggestedPayee> {
  const amount = context.amount && context.amount.units > 0 ? context.amount : null;
  const { kind, category, account, today } = context;
  if (limit <= 0 || (!category && !amount)) {
    return [];
  }

  const through = isoDate(today);
  const byName = new Map(ledger.merchants.map((m) => [foldPayee(m.title), m]));
  const effective: HistoryContext = { kind, account, amount, today };
  const candidates = new Map<
    string,
    { value: string; label: string; latestDate: string; latestChanged: number }
  >();
  const evidence = new Map<string, number>();
  const scores = new Map<string, number>();
  const exact = new Map<string, number>();
  let exactTotal = 0;

  for (const t of history) {
    if (t.deleted || t.date > through) {
      continue;
    }
    if (movementOf(t, ledger.accountsById) !== kind) {
      continue;
    }
    if (category && !t.tag?.includes(category)) {
      continue;
    }

    const sameEntry = isSameEntry(t, ledger, effective);
    if (sameEntry) {
      exactTotal += 1;
    }

    const resolved = resolvePayee(t, ledger, byName);
    if (!resolved) {
      continue;
    }

    const age = Math.max(0, today.getTime() - Date.parse(t.date)) / DAY_MS;
    const recency = 0.5 ** (age / HALF_LIFE_DAYS);
    let amountFactor = 1;
    if (amount) {
      const similar = sameEntry ? 1 : likeness(amount, t, ledger);
      if (!category && similar < MIN_AMOUNT_LIKENESS) {
        continue;
      }
      amountFactor = category ? AMOUNT_FLOOR + (1 - AMOUNT_FLOOR) * similar : similar;
    }
    // With a category chosen, category history itself is the evidence (an unusual amount re-ranks
    // without hiding the category's usual places). With only an amount, similarity is the evidence.
    const rowEvidence = category ? recency : recency * amountFactor;
    const onAccount = Boolean(
      account && (t.outcomeAccount === account || t.incomeAccount === account),
    );
    const score = recency * amountFactor * (onAccount ? ACCOUNT_WEIGHT : 1);

    const existing = candidates.get(resolved.key);
    if (
      !existing ||
      t.date > existing.latestDate ||
      (t.date === existing.latestDate && t.changed > existing.latestChanged)
    ) {
      candidates.set(resolved.key, {
        value: resolved.value,
        label: resolved.label,
        latestDate: t.date,
        latestChanged: t.changed,
      });
    }
    evidence.set(resolved.key, (evidence.get(resolved.key) ?? 0) + rowEvidence);
    scores.set(resolved.key, (scores.get(resolved.key) ?? 0) + score);
    if (sameEntry) {
      exact.set(resolved.key, (exact.get(resolved.key) ?? 0) + 1);
    }
  }

  const routine =
    exactTotal > 0
      ? [...exact].find(([, times]) => times >= ROUTINE_TIMES && times * 2 > exactTotal)?.[0]
      : undefined;
  const minEvidence = category ? MIN_CATEGORY_EVIDENCE : MIN_AMOUNT_EVIDENCE;

  return [...candidates.entries()]
    .filter(([key]) => key === routine || (evidence.get(key) ?? 0) >= minEvidence)
    .sort(
      ([keyA, a], [keyB, b]) =>
        Number(keyB === routine) - Number(keyA === routine) ||
        (scores.get(keyB) ?? 0) - (scores.get(keyA) ?? 0) ||
        b.latestDate.localeCompare(a.latestDate) ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit)
    .map(([, { value, label }]) => ({ value, label }));
}

function resolvePayee(
  t: Transaction,
  ledger: Ledger,
  byName: ReadonlyMap<string, Ledger["merchants"][number]>,
): { key: string; value: string; label: string } | null {
  const merchant = t.merchant ? ledger.merchantsById.get(t.merchant) : undefined;
  if (merchant) {
    const value = payeeValue.merchant(merchant.id);
    return { key: value, value, label: merchant.title };
  }
  const raw = t.payee?.trim();
  if (!raw) {
    return null;
  }
  const folded = foldPayee(raw);
  if (!folded) {
    return null;
  }
  const byTitle = byName.get(folded);
  if (byTitle) {
    const value = payeeValue.merchant(byTitle.id);
    return { key: value, value, label: byTitle.title };
  }
  return {
    key: payeeValue.text(folded),
    value: payeeValue.text(raw),
    label: raw,
  };
}

/**
 * Rank known payees by what the reader has recently used for this kind of transaction. With a category
 * chosen, the places used in it come first, most used and most recent first, and the rest after them.
 * A row that only has the payee's name, with no payee record linked, counts for the record of that name.
 */
export function payeeScores(
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  context: HistoryContext,
  category: string | undefined,
): ReadonlyMap<string, number> {
  const through = isoDate(context.today);
  const byName = new Map(ledger.merchants.map((m) => [foldPayee(m.title), m.id]));
  const scores = new Map<string, number>();
  for (const t of history) {
    const merchant = t.merchant ?? byName.get(foldPayee(t.payee));
    if (!merchant || t.deleted || t.date > through) {
      continue;
    }
    if (movementOf(t, ledger.accountsById) !== context.kind) {
      continue;
    }
    const inCategory = !category || t.tag?.includes(category);
    const score = historyWeight(t, ledger, context) * (inCategory ? 1 : OTHER_CATEGORY_SHARE);
    scores.set(merchant, (scores.get(merchant) ?? 0) + score);
  }
  return scores;
}

function historyWeight(t: Transaction, ledger: Ledger, { amount, account, today }: HistoryContext) {
  const age = Math.max(0, today.getTime() - Date.parse(t.date)) / DAY_MS;
  let score = 0.5 ** (age / HALF_LIFE_DAYS);
  if (amount) {
    score *= AMOUNT_FLOOR + (1 - AMOUNT_FLOOR) * likeness(amount, t, ledger);
  }
  if (account && (t.outcomeAccount === account || t.incomeAccount === account)) {
    score *= ACCOUNT_WEIGHT;
  }
  return score;
}

/**
 * How alike the typed amount and a row's are, 1 for the same and towards 0 as they part: compared on
 * a log scale, so 500 against 700 is as close as 5 000 against 7 000. A row in another currency is
 * converted to the typed one at today's rate first; one that cannot be converted is not alike.
 */
function likeness(amount: Money, t: Transaction, ledger: Ledger): number {
  const movement = movementOf(t, ledger.accountsById);
  const original = originalAmount(t, movement);
  const shown =
    original && original.instrument === amount.instrument ? original : shownAmount(t, movement);
  let other: Money;
  try {
    other =
      shown.instrument === amount.instrument
        ? shown
        : convert(shown, amount.instrument, ledger.instruments).money;
  } catch {
    return 0;
  }
  if (other.units <= 0 || amount.units <= 0) {
    return 0;
  }
  // a ratio of two amounts in one currency, for ranking only: no money is computed from it
  const distance = Math.log(amount.units / other.units) / AMOUNT_SPREAD;
  return Math.exp(-(distance * distance) / 2);
}

/**
 * The accounts this reader's expenses in `history` were paid from, the one with the most of them
 * first. In a shared account, what the others entered does not count.
 */
export function usualAccounts(
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  today: string,
): Array<string> {
  const times = new Map<string, number>();
  for (const t of history) {
    const account = t.outcomeAccount;
    if (!account || t.deleted || t.date > today || t.user !== ledger.user.id) {
      continue;
    }
    if (movementOf(t, ledger.accountsById) === "expense") {
      times.set(account, (times.get(account) ?? 0) + 1);
    }
  }
  return [...times].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * The accounts this reader pays a payee, or files a category, from (or receives it on), the most
 * used first: each past row of the same payee votes 3 for its account, one of the same category 1,
 * fading with age as the categories' votes do. Empty with neither chosen.
 */
export function frequentAccounts(
  history: ReadonlyArray<Transaction>,
  ledger: Ledger,
  context: { kind: "expense" | "income"; today: Date },
  { payee, category }: { payee: string; category: string | undefined },
): Array<string> {
  if (!payee && !category) {
    return [];
  }
  const through = isoDate(context.today);
  const merchant = payee.startsWith("merchant:") ? payee.slice("merchant:".length) : undefined;
  const text = payee.startsWith("payee:") ? foldPayee(payee.slice("payee:".length)) : undefined;
  const byName = new Map(ledger.merchants.map((m) => [foldPayee(m.title), m.id]));
  const votes = new Map<string, number>();
  for (const t of history) {
    if (t.deleted || t.date > through || movementOf(t, ledger.accountsById) !== context.kind) {
      continue;
    }
    const account = context.kind === "income" ? t.incomeAccount : t.outcomeAccount;
    if (!account) {
      continue;
    }
    const row = t.merchant ?? byName.get(foldPayee(t.payee));
    const samePayee = (merchant && row === merchant) || (text && foldPayee(t.payee) === text);
    const evidence =
      (samePayee ? SAME_PAYEE_EVIDENCE : 0) + (category && t.tag?.includes(category) ? 1 : 0);
    if (!evidence) {
      continue;
    }
    const age = Math.max(0, context.today.getTime() - Date.parse(t.date)) / DAY_MS;
    votes.set(account, (votes.get(account) ?? 0) + evidence * 0.5 ** (age / HALF_LIFE_DAYS));
  }
  return [...votes].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
