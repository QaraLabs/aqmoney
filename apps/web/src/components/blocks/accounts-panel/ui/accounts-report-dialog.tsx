import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "#/components/ui/dialog.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Debts } from "@aqmoney/core/accounts-panel/panel.ts";
import { accountsReport } from "@aqmoney/core/accounts-panel/report.ts";
import type { BalanceSlice } from "@aqmoney/core/accounts-panel/report.ts";

// Structure of the ledger's accounts and debts (on balance accounts, on all accounts, person
// debts, and positive holdings distributed by currency). Respects hidden balance groups.
export function AccountsReportDialog({
  ledger,
  debts,
  open,
  onOpenChange,
}: {
  ledger: Ledger;
  debts: Debts | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const locale = useSelector(localeAtom);
  const hidden = useSelector(hiddenGroups.atom);
  const main = ledger.currencyOf(ledger.currency);

  const report = useMemo(
    () =>
      accountsReport(
        ledger.accounts,
        debts ?? {
          owedToMePeople: [],
          iOwePeople: [],
          owedToMe: { units: 0, instrument: ledger.currency },
          iOwe: { units: 0, instrument: ledger.currency },
          rateDate: null,
        },
        ledger.currency,
        ledger.instruments,
      ),
    [ledger, debts],
  );

  const hideBalance = hidden.includes("accounts");
  const hideCurrencies = hideBalance || hidden.includes("savings") || hidden.includes("reserves");
  const hideAll = hideCurrencies || hidden.includes("loans");
  const hideDebts = hidden.includes("debts");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{m.accounts_report_title()}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <BalanceSection
            title={m.accounts_report_in_balance()}
            slice={report.inBalance}
            currency={main}
            hidden={hideBalance}
          />

          <BalanceSection
            title={m.accounts_report_all()}
            slice={report.allAccounts}
            currency={main}
            hidden={hideAll}
          />

          {(report.debts.owedToMe.units > 0 || report.debts.iOwe.units > 0) && (
            <section className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="type-label text-muted-foreground">{m.accounts_group_debts()}</h3>
              <dl className="flex flex-col gap-1.5">
                <ReportRow label={m.accounts_debts_owed_to_me()}>
                  <Amount
                    value={report.debts.owedToMe}
                    currency={main}
                    tone={hideDebts ? "plain" : "income"}
                    hidden={hideDebts}
                  />
                </ReportRow>
                <ReportRow label={m.accounts_debts_i_owe()}>
                  <Amount
                    value={report.debts.iOwe}
                    currency={main}
                    tone={hideDebts ? "plain" : "negative"}
                    hidden={hideDebts}
                  />
                </ReportRow>
                <ReportRow label={m.accounts_report_net()} strong>
                  <Amount
                    value={report.debts.net}
                    currency={main}
                    tone={report.debts.net.units < 0 && !hideDebts ? "negative" : "plain"}
                    hidden={hideDebts}
                  />
                </ReportRow>
              </dl>
            </section>
          )}

          {report.currencies.length > 0 && (
            <section className="flex flex-col gap-3 border-t border-border pt-4">
              <h3 className="type-label text-muted-foreground">
                {m.accounts_report_by_currency()}
              </h3>
              <div className="flex flex-col gap-3">
                {report.currencies.map((item) => {
                  const info = ledger.currencyOf(item.instrument);
                  const foreign = item.instrument !== ledger.currency;
                  return (
                    <div key={item.instrument} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex items-baseline gap-2">
                          <span className="font-medium text-foreground">{info.shortTitle}</span>
                          <span className="type-label text-muted-foreground tabular-nums">
                            {hideCurrencies ? "•••" : formatPercent(item.share, locale)}
                          </span>
                        </span>
                        <span className="flex items-baseline gap-2 tabular-nums">
                          <Amount value={item.native} currency={info} hidden={hideCurrencies} />
                          {foreign && (
                            <Amount
                              value={item.converted}
                              currency={main}
                              tone="muted"
                              size="label"
                              hidden={hideCurrencies}
                            />
                          )}
                        </span>
                      </div>
                      <Progress
                        value={hideCurrencies ? 0 : item.share * 100}
                        aria-label={info.shortTitle}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BalanceSection({
  title,
  slice,
  currency,
  hidden,
}: {
  title: string;
  slice: BalanceSlice;
  currency: ReturnType<Ledger["currencyOf"]>;
  hidden: boolean;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="type-label text-muted-foreground">{title}</h3>
      <dl className="flex flex-col gap-1.5">
        <ReportRow label={m.accounts_report_positive()}>
          <Amount value={slice.positive} currency={currency} hidden={hidden} />
        </ReportRow>
        {slice.negative.units < 0 && (
          <ReportRow label={m.accounts_report_negative()}>
            <Amount
              value={slice.negative}
              currency={currency}
              tone={hidden ? "plain" : "negative"}
              hidden={hidden}
            />
          </ReportRow>
        )}
        <ReportRow label={m.accounts_report_net()} strong>
          <Amount
            value={slice.net}
            currency={currency}
            tone={slice.net.units < 0 && !hidden ? "negative" : "plain"}
            hidden={hidden}
          />
        </ReportRow>
      </dl>
    </section>
  );
}

function ReportRow({
  label,
  strong = false,
  children,
}: {
  label: string;
  strong?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-medium text-foreground" : "text-muted-foreground"}>{label}</dt>
      <dd className={strong ? "font-medium" : undefined}>{children}</dd>
    </div>
  );
}
