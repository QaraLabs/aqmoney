import { parse } from "tldts-icann";

import { transactionKind } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// What the transactions say about each payee record. ZenMoney keeps only a payee's name, so the
// rest is read from the rows linked to it: how the bank words it (to find it by that wording),
// whether it is a place or a person owed, and the website its logo comes from.

export interface MerchantUsage {
  /** Live transactions linked to it. */
  readonly count: number;
  /** Paid or was paid: a shop, an employer. */
  readonly place: boolean;
  /** Named on a debt: someone who owes or is owed. */
  readonly person: boolean;
  /** Folded payee texts and bank wordings of its rows other than its own name. */
  readonly terms: ReadonlyArray<string>;
  /** The website named most often in its rows' texts, else in its name. */
  readonly domain: string | null;
}

/** A payee name or bank wording as it is compared: case, punctuation and ё aside. */
export function foldPayee(text: string | null | undefined): string {
  return (text ?? "")
    .toLocaleLowerCase()
    .replaceAll("ё", "е")
    .replaceAll(/[\s.,;!?():\-"'&«»„”`*]+/g, " ")
    .trim();
}

const domainCandidate =
  /(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?/gu;

/**
 * The registrable domains written in a text ("APPLE.COM/BILL" names apple.com). Only a name under
 * a real public suffix counts, so "IP.IVANOV" or an address is not taken for a website.
 */
export function websiteDomains(text: string | null | undefined): Array<string> {
  if (!text) {
    return [];
  }
  const domains = new Set<string>();
  for (const match of text.matchAll(domainCandidate)) {
    // the host of an e-mail address is not the payee's site
    if (match.index > 0 && text[match.index - 1] === "@") {
      continue;
    }
    const { domain, isIcann } = parse(match[0]);
    if (domain && isIcann) {
      domains.add(domain);
    }
  }
  return [...domains];
}

/** The first website named in the texts, in their order. */
export function websiteDomain(...texts: ReadonlyArray<string | null | undefined>): string | null {
  for (const text of texts) {
    const domain = websiteDomains(text)[0];
    if (domain !== undefined) {
      return domain;
    }
  }
  return null;
}

export function merchantUsage(
  merchants: ReadonlyArray<Merchant>,
  transactions: ReadonlyArray<Transaction>,
  accountsById: ReadonlyMap<string, Account>,
): Map<string, MerchantUsage> {
  interface Draft {
    count: number;
    place: boolean;
    person: boolean;
    readonly terms: Set<string>;
    readonly domains: Map<string, number>;
  }
  const drafts = new Map<string, Draft>();
  // bank wordings repeat across rows: each is folded and searched for a domain once
  const read = new Map<
    string,
    { readonly term: string; readonly domains: ReadonlyArray<string> }
  >();
  const readText = (text: string) => {
    let result = read.get(text);
    if (!result) {
      result = { term: foldPayee(text), domains: websiteDomains(text) };
      read.set(text, result);
    }
    return result;
  };

  for (const t of transactions) {
    if (t.deleted || t.merchant === null) {
      continue;
    }
    let draft = drafts.get(t.merchant);
    if (!draft) {
      draft = { count: 0, place: false, person: false, terms: new Set(), domains: new Map() };
      drafts.set(t.merchant, draft);
    }
    draft.count += 1;
    if (transactionKind(t, accountsById) === "debt") {
      draft.person = true;
    } else {
      draft.place = true;
    }
    const named = new Set<string>();
    for (const text of [t.payee, t.originalPayee]) {
      if (!text) {
        continue;
      }
      const { term, domains } = readText(text);
      if (term) {
        draft.terms.add(term);
      }
      for (const domain of domains) {
        named.add(domain);
      }
    }
    for (const domain of named) {
      draft.domains.set(domain, (draft.domains.get(domain) ?? 0) + 1);
    }
  }

  const usage = new Map<string, MerchantUsage>();
  for (const merchant of merchants) {
    const draft = drafts.get(merchant.id);
    const title = foldPayee(merchant.title);
    const [domain] = [...(draft?.domains ?? [])].sort(
      ([a, countA], [b, countB]) => countB - countA || a.localeCompare(b),
    )[0] ?? [websiteDomain(merchant.title)];
    usage.set(merchant.id, {
      count: draft?.count ?? 0,
      place: draft?.place ?? false,
      person: draft?.person ?? false,
      terms: [...(draft?.terms ?? [])].filter((term) => term !== title),
      domain,
    });
  }
  return usage;
}

/**
 * The website of a payee by its name, as `merchantUsage` finds it for a record of that name, else one
 * the name itself gives. The transactions are read once, on the first call: most pages never ask.
 */
export function payeeWebsites(
  ...source: Parameters<typeof merchantUsage>
): (payee: string) => string | null {
  let byName: ReadonlyMap<string, string | null> | undefined;
  return (payee) => {
    if (!byName) {
      const usage = merchantUsage(...source);
      byName = new Map(
        source[0].map(({ id, title }) => [foldPayee(title), usage.get(id)?.domain ?? null]),
      );
    }
    return byName.get(foldPayee(payee)) ?? websiteDomain(payee);
  };
}

/**
 * How well a payee answers a search: 0 when its name holds every word, 1 when the payee text or
 * bank wording of one of its rows does, null when neither. `words` are folded (`foldPayee`).
 */
export function payeeMatch(
  title: string,
  usage: MerchantUsage | undefined,
  words: ReadonlyArray<string>,
): 0 | 1 | null {
  const holds = (text: string) => words.every((word) => text.includes(word));
  if (holds(foldPayee(title))) {
    return 0;
  }
  if (usage?.terms.some(holds)) {
    return 1;
  }
  return null;
}
