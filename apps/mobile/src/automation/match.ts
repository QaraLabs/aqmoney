import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { toUnits } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { accountGroup, otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Company } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import {
  shownAccount,
  shownAccounts,
  sidesOf,
} from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";

import { namedBank } from "#/lib/bank-logo.ts";

// Automatic Apple Pay card & bank notification → AqMoney account matching.
// Follows one strict rule: match only when a tier yields a single unambiguous winner.
// Otherwise return null so the reader picks once and AqMoney remembers the link.

export interface MatchContext {
  /** Remembered card label (normalised via `cardKey`) → account id. */
  readonly links?: ReadonlyMap<string, string>;
  /** ZenMoney company records from the replica, when present. */
  readonly companies?: ReadonlyMap<number, Company>;
  /** Bundled ZenMoney bank names by company id (`bankNames` from contrib/banks). */
  readonly bankNames?: ReadonlyMap<number, string>;
}

/** Payment account types eligible for automatic Apple Pay / bank card matching. */
const PAYMENT_TYPES = new Set(["ccard", "checking", "emoney"]);

/** Generic words present on many cards/banks that never distinguish one account from another. */
const STOP_WORDS = new Set([
  "card",
  "cards",
  "debit",
  "credit",
  "bank",
  "banks",
  "jsc",
  "ao",
  "llp",
  "too",
  "llc",
  "inc",
  "ltd",
  "kazakhstan",
  "kazahstan",
  "russia",
  "finance",
  "finans",
  "deposit",
  "depozit",
  "payment",
  "payments",
  "pay",
  "app",
  "superapp",
  "mobile",
  "online",
  "digital",
  "virtual",
  "personal",
  "business",
  "account",
  "wallet",
  "pass",
  "method",
  "the",
  "my",
  "kz",
  "ru",
  "com",
  "net",
  "org",
  "www",
  "visa",
  "mastercard",
  "mir",
  "unionpay",
  "amex",
  "karta",
  "karty",
  "oplata",
  "schet",
]);

/**
 * Bilingual aliases for institutions whose contrib/banks name is Cyrillic-only while Apple Wallet or
 * mobile apps identify them in English (when the server omits `company.www` / `fullTitle`).
 */
const BANK_ALIASES = new Map<number, ReadonlyArray<string>>([
  [15_361, ["bcc", "centercredit", "bccpay"]],
  [15_452, ["bereke"]],
  [15_488, ["eurasian"]],
  [15_500, ["homecredit"]],
  [4382, ["sber", "sberbank"]],
  [4902, ["tbank", "tinkoff"]],
  [4620, ["alfa", "alfabank"]],
]);

const CYRILLIC_TO_LATIN = new Map<string, string>([
  ["а", "a"],
  ["ә", "a"],
  ["б", "b"],
  ["в", "v"],
  ["г", "g"],
  ["ғ", "g"],
  ["д", "d"],
  ["е", "e"],
  ["ё", "e"],
  ["ж", "zh"],
  ["з", "z"],
  ["и", "i"],
  ["й", "i"],
  ["к", "k"],
  ["қ", "k"],
  ["л", "l"],
  ["м", "m"],
  ["н", "n"],
  ["ң", "n"],
  ["о", "o"],
  ["ө", "o"],
  ["п", "p"],
  ["р", "r"],
  ["с", "s"],
  ["т", "t"],
  ["у", "u"],
  ["ұ", "u"],
  ["ү", "u"],
  ["ф", "f"],
  ["х", "h"],
  ["һ", "h"],
  ["ц", "c"],
  ["ч", "ch"],
  ["ш", "sh"],
  ["щ", "sh"],
  ["ъ", ""],
  ["ы", "y"],
  ["і", "i"],
  ["ь", ""],
  ["э", "e"],
  ["ю", "yu"],
  ["я", "ya"],
]);

function toLatin(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) {
    out += CYRILLIC_TO_LATIN.get(ch) ?? ch;
  }
  return out;
}

/** Stable lookup key for a Wallet card or bank app label in `shortcut_cards`. */
export function cardKey(label: string): string {
  return label.trim().replace(/^#+/, "").replaceAll(/\s+/g, " ").toLowerCase();
}

/** Compact alphanumeric signature for exact name matching (e.g. `#bccpay` ↔ `BCC PAY`). */
function compact(text: string): string {
  return toLatin(text).replaceAll(/[^a-z0-9]/g, "");
}

/** Distinctive tokens extracted from a card, account or bank label. */
function tokensOf(text: string): Set<string> {
  // Keep both whole words (`CenterCredit` → `centercredit`) and camelCase splits (`ForteBank` → `forte`).
  const whole = toLatin(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const split = toLatin(text.replaceAll(/([a-zа-яё])([A-ZА-ЯЁ])/g, "$1 $2"))
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out = new Set<string>();
  const push = (token: string) => {
    if (token.length >= 2 && !STOP_WORDS.has(token) && !/^\d+$/.test(token)) {
      out.add(token);
    }
  };
  for (const word of [...whole, ...split]) {
    push(word);
    // Strip trailing `bank` / `pay` from fused names (`fortebank` → `forte`, `bccpay` → `bcc`).
    for (const suffix of ["bank", "pay"]) {
      if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
        push(word.slice(0, -suffix.length));
      }
    }
  }
  return out;
}

function domainTokens(www: string | null | undefined): Set<string> {
  if (!www) {
    return new Set();
  }
  const host = www
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .split("/")[0]
    ?.split(".")[0];
  return host ? tokensOf(host) : new Set();
}

function extractDigits(card: string, cardDigits: string): string {
  if (/^\d{4}$/.test(cardDigits)) {
    return cardDigits;
  }
  const hit =
    /(?:\*{1,4}|[•●▪]{2,4})\s*(\d{4})(?!\d)/.exec(card)?.[1] ??
    /(?:^|[\s(-])(\d{4})\s*\)?$/.exec(card.trim())?.[1];
  return hit ?? "";
}

/** Own open accounts that represent payment cards / spending accounts (excludes cash, savings, loans, debts). */
export function eligibleCardAccounts(ledger: Ledger): ReadonlyArray<Account> {
  const own = ledger.accounts.filter(
    (account) =>
      otherHolder(account, ledger.users, ledger.user.id) === undefined &&
      accountGroup(account) === "accounts" &&
      PAYMENT_TYPES.has(account.type),
  );
  return shownAccounts(own, ledger.joined);
}

/** Own open accounts that Shortcuts may receive payments for (cards, checking, emoney, cash, deposits). */
export function ownOpenAccounts(ledger: Ledger): ReadonlyArray<Account> {
  return ledger.accounts.filter(
    (account) =>
      account.type !== "debt" && otherHolder(account, ledger.users, ledger.user.id) === undefined,
  );
}

function hasSyncDigits(account: Account, digits: string, ledger: Ledger): boolean {
  return sidesOf(account, ledger.joined).some((side) =>
    side.syncID?.some((id) => {
      const clean = id.replaceAll(/\D/g, "");
      return clean.length >= 4 && clean.slice(-4) === digits;
    }),
  );
}

function bankTokensOf(account: Account, context: MatchContext): Set<string> {
  const out = new Set<string>();
  const companyId = account.company ?? namedBank(account.title, account.type);
  if (companyId === null) {
    return out;
  }
  const company = context.companies?.get(companyId);
  if (company) {
    for (const token of tokensOf(company.title)) {
      out.add(token);
    }
    if (company.fullTitle) {
      for (const token of tokensOf(company.fullTitle)) {
        out.add(token);
      }
    }
    for (const token of domainTokens(company.www)) {
      out.add(token);
    }
  }
  const bundled = context.bankNames?.get(companyId);
  if (bundled) {
    for (const token of tokensOf(bundled)) {
      out.add(token);
    }
  }
  for (const alias of BANK_ALIASES.get(companyId) ?? []) {
    out.add(alias);
  }
  return out;
}

/**
 * Matches a Wallet card or bank notification to a single AqMoney account without guessing.
 * Returns the matched account (possibly a funded joined currency side), or null when ambiguous or unknown.
 */
export function matchAccount(
  input: {
    readonly account: string;
    readonly card: string;
    readonly cardDigits: string;
  },
  ledger: Ledger,
  context: MatchContext = {},
): Account | null {
  // Tier 0: explicit account chosen in a custom shortcut (or already resolved when recorded).
  if (input.account) {
    return ledger.accountsById.get(input.account) ?? null;
  }

  // Tier 1: remembered card → account binding from `shortcut_cards`.
  const key = cardKey(input.card);
  if (key && context.links) {
    const linkedId = context.links.get(key);
    const linked = linkedId ? ledger.accountsById.get(linkedId) : undefined;
    if (
      linked &&
      !linked.archive &&
      otherHolder(linked, ledger.users, ledger.user.id) === undefined
    ) {
      return linked;
    }
  }

  const cards = eligibleCardAccounts(ledger);

  // Tier 2: exact last four digits against `account.syncID`.
  const digits = extractDigits(input.card, input.cardDigits);
  if (digits) {
    const cardHits = cards.filter((account) => hasSyncDigits(account, digits, ledger));
    if (cardHits.length === 1) {
      return cardHits[0] ?? null;
    }
    if (cardHits.length > 1) {
      return null;
    }
    // Fallback to other own non-loan open accounts (e.g. a deposit with syncID).
    const otherHits = shownAccounts(
      ownOpenAccounts(ledger).filter((account) => account.type !== "loan"),
      ledger.joined,
    ).filter((account) => hasSyncDigits(account, digits, ledger));
    if (otherHits.length === 1) {
      return otherHits[0] ?? null;
    }
  }

  if (!input.card.trim() || cards.length === 0) {
    return null;
  }

  // Tier 3: exact normalised card title match (including segments from `title · app`).
  const segments = [
    input.card,
    ...input.card
      .split(" · ")
      .map((part) => part.trim())
      .filter(Boolean),
  ];
  const compactSegments = new Set(
    segments.flatMap((part) => {
      const folded = compact(part);
      return folded.length >= 2 ? [folded] : [];
    }),
  );
  if (compactSegments.size > 0) {
    const exact = cards.filter((account) => compactSegments.has(compact(account.title)));
    if (exact.length === 1) {
      return exact[0] ?? null;
    }
  }

  // Tier 4: distinctive token scoring against account title and institution name.
  const cardTokens = tokensOf(input.card);
  if (cardTokens.size === 0) {
    return null;
  }
  const scored = cards
    .map((account) => {
      const titleTokens = tokensOf(account.title);
      const bankTokens = bankTokensOf(account, context);
      let titleHits = 0;
      let bankHits = 0;
      for (const token of cardTokens) {
        if (titleTokens.has(token)) {
          titleHits += 1;
        }
        if (bankTokens.has(token)) {
          bankHits += 1;
        }
      }
      return { account, score: titleHits * 3 + bankHits * 2 };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  const second = scored[1];
  if (best && (!second || best.score > second.score)) {
    return best.account;
  }
  return null;
}

/**
 * For a joined multi-currency card (e.g. `Super Card` KZT + `Super Card · USD`), pick the currency side
 * that matches the payment only when that side holds enough balance to cover it; otherwise keep the base
 * account so the reader confirms the converted charge.
 */
export function resolveCurrencySide(base: Account, amount: Money | null, ledger: Ledger): Account {
  if (!amount || amount.instrument === base.instrument) {
    return base;
  }
  const side = sidesOf(base, ledger.joined).find(
    (candidate) => candidate.instrument === amount.instrument,
  );
  if (side && toUnits(side.balance) >= amount.units) {
    return side;
  }
  return base;
}

/** The shown account id for storing a card link (multi-currency cards link to their main account). */
export function canonicalAccountId(accountId: string, ledger: Ledger): string {
  const account = ledger.accountsById.get(accountId);
  return account ? shownAccount(account, ledger.joined).id : accountId;
}
