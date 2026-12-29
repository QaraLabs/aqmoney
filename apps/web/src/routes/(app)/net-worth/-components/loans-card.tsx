import { useSelector } from "@tanstack/react-store";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { LoanProgress } from "../-lib/loans.ts";

// Each open loan: how much of it is paid, paid and left in its own currency, and the plan still
// ahead (how many payments, the next one and the last). No interest: ZenMoney does not split a
// payment into principal and interest.
export function LoansCard({
  loans,
  ledger,
  hidden,
}: {
  loans: ReadonlyArray<LoanProgress>;
  ledger: Ledger;
  /** The loans group is hidden on this device: amounts show as dots. */
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  if (loans.length === 0) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.loans_title()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {loans.map(({ account, paid, left, share, planned }) => {
          const currency = ledger.currencyOf(account.instrument);
          const next = planned[0];
          const last = planned.at(-1);
          return (
            <section key={account.id} className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <AccountGlyph account={account} />
                <h3 className="flex-1 truncate type-title">{account.title}</h3>
                {share !== null && (
                  <span className="text-muted-foreground tabular-nums">
                    {m.loans_paid_share({ share: formatPercent(share, locale) })}
                  </span>
                )}
              </div>
              <Progress
                value={share === null ? null : share * 100}
                aria-label={m.loans_progress_label({ name: account.title })}
              />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                <div>
                  <dt className="type-label text-muted-foreground">{m.loans_paid()}</dt>
                  <dd>
                    <Amount value={paid} currency={currency} hidden={hidden} />
                  </dd>
                </div>
                <div>
                  <dt className="type-label text-muted-foreground">{m.loans_left()}</dt>
                  <dd>
                    <Amount value={left} currency={currency} hidden={hidden} />
                  </dd>
                </div>
                {next && (
                  <div>
                    <dt className="type-label text-muted-foreground">
                      {m.loans_next({ date: formatDate(next.date, locale) })}
                    </dt>
                    <dd>
                      <Amount value={next.amount} currency={currency} hidden={hidden} />
                    </dd>
                  </div>
                )}
                {last && (
                  <div>
                    <dt className="type-label text-muted-foreground">
                      {m.loans_planned({ count: planned.length })}
                    </dt>
                    <dd>{m.loans_last({ date: formatDate(last.date, locale) })}</dd>
                  </div>
                )}
              </dl>
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
