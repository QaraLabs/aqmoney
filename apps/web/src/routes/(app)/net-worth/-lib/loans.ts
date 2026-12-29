import { money, negate, ratio, sumMoney, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

// How far each open loan is paid off, from what ZenMoney holds: the payments made into it, the
// balance still owed, and the payments still planned. ZenMoney keeps a payment as one amount, so
// there is no split into principal and interest here; `left` is whatever the balance says, which
// a reader may keep as the principal or as everything still to pay.

export interface LoanProgress {
  readonly account: Account;
  /**
   * Paid into the loan by transfers from the reader's other accounts, in the loan's currency.
   * Corrections on the loan account itself (one account on both legs) are not payments.
   */
  readonly paid: Money;
  /** What the balance says is still owed, positive. */
  readonly left: Money;
  /** Share of paid + left that is paid; null when both are zero. */
  readonly share: number | null;
  /** Planned payments into the loan from `today` on, by date. */
  readonly planned: ReadonlyArray<{ readonly date: string; readonly amount: Money }>;
}

/** Every open loan with its payments, balance and plan, by title. */
export function loanProgress(
  accounts: Iterable<Account>,
  transactions: ReadonlyArray<Transaction>,
  markers: ReadonlyArray<ReminderMarker>,
  today: string,
): Array<LoanProgress> {
  return [...accounts]
    .filter((a) => !a.archive && accountGroup(a) === "loans")
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((account) => {
      const into = (t: Pick<Transaction, "incomeAccount" | "outcomeAccount">) =>
        t.incomeAccount === account.id && t.outcomeAccount !== account.id;
      const paid = sumMoney(
        account.instrument,
        transactions.flatMap((t) => (!t.deleted && into(t) ? [transactionLegs(t).income] : [])),
      );
      const left = negate(money(account.balance, account.instrument));
      const whole = sumMoney(account.instrument, [paid, left]);
      const planned = markers
        .filter((p) => p.state === "planned" && p.date >= today && into(p))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((p) => ({ date: p.date, amount: transactionLegs(p).income }));
      return { account, paid, left, share: ratio(paid, whole), planned };
    });
}
