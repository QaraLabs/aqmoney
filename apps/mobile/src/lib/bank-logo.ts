// ZenMoney's bank logos by company id (`account.company`), and the bank an account's own name says. The same rules
// as apps/web/src/lib/bank-logo.ts; the files are bundled by scripts/bank-logos.mjs.
import { bankFiles, bankNames } from "./bank-logos.gen.ts";

const FREEDOM = 15_492;

export function namedBank(title: string, type: string): number | null {
  if (type === "deposit" && /^депозит\s+["«]копилка["»]$/i.test(title.trim())) {
    return FREEDOM;
  }
  const [prefix] = title.split(" — ", 2);
  if (!prefix || prefix === title) {
    return null;
  }
  const name = prefix.toLowerCase();
  if (name === "freedom") {
    return FREEDOM;
  }
  const matches = bankNames.filter(([, bank]) => bank.toLowerCase() === name);
  return matches.length === 1 ? (matches[0]?.[0] ?? null) : null;
}

/** The bundled logo of a ZenMoney company, or undefined when there is none. */
export const bankLogo = (company: number | null): number | undefined =>
  company === null ? undefined : bankFiles[company]?.();

/** Logos in near-black with no ground of their own, which vanish on the dark theme without one. */
export const darkLogos: ReadonlySet<number> = new Set([15_371, 15_936, 5152]);
