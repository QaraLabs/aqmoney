import { banksWithLogos } from "#/lib/bank-logo.ts";
import type { BankPlugin } from "#/shared/api/aqmoney/banks.ts";

// ZenMoney's titles of banks (contrib/banks), except where the bank has been renamed since.
const renamed: Partial<Record<number, string>> = { 15492: "Freedom Bank Kazakhstan" };

const banks = new Map(banksWithLogos.map((bank) => [bank.id, bank]));

/** The bank's name and country, or the plugin's id when ZenMoney has no such bank: a plugin's
 * description can run to a paragraph. */
export function bankName(plugin: BankPlugin): { name: string; country: string | undefined } {
  const bank = plugin.company === null ? undefined : banks.get(plugin.company);
  return {
    name: (bank && (renamed[bank.id] ?? bank.name)) ?? plugin.id,
    // an exchange or a wallet has no country
    country: bank?.country === "UNKNOWN" ? undefined : bank?.country,
  };
}
