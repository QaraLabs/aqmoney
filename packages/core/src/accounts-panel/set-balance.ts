import { evaluateAmount, fromUnits, toUnits } from "#/lib/money.ts";
import type { Units } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { buildTransaction } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Setting an account to what it actually holds, in ZenMoney's two ways: an adjustment transaction for the
// difference, or no transaction, the opening balance taking the difference.

/** The typed balance: the editor's arithmetic, plus a leading minus for an overdraft or a debt. */
export function parseBalance(input: string): Units | null {
  const text = input.trim();
  return evaluateAmount(/^[-−–]/.test(text) ? `0${text}` : text);
}

/** A loan's or deposit's `startBalance` is not part of its balance, so only a transaction can move it. */
export const canSetWithoutAdjustment = (a: Pick<Account, "type">): boolean =>
  a.type !== "loan" && a.type !== "deposit";

/** The account whose balance reads `target` with no transaction. The server recomputes `balance` itself. */
export function withBalance(account: Account, target: Units): Account {
  const difference = target - toUnits(account.balance);
  return {
    ...account,
    balance: fromUnits(target),
    startBalance: fromUnits(toUnits(account.startBalance) + difference),
  };
}

/** The income or expense that takes the account to `target`, which must differ from its balance. */
export function adjustmentTo(
  account: Account,
  target: Units,
  details: { user: number; date: string; category: string; comment: string },
): Transaction {
  const difference = target - toUnits(account.balance);
  return buildTransaction(
    {
      kind: difference > 0 ? "income" : "expense",
      account,
      amount: { units: Math.abs(difference), instrument: account.instrument },
      tags: details.category ? [details.category] : [],
      date: details.date,
      comment: details.comment,
    },
    { user: details.user },
  );
}
