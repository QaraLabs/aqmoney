import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { currencyName } from "#/lib/currency-name.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { exchangeQuote } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { rateCurrencies } from "../-lib/rate-currencies.ts";

const RATES_SOURCE = "https://frankfurter.dev";

// The same current rates as the balances. Each quote is in the main currency and has a date.
export function ExchangeRates() {
  const state = useLedger();
  const ledger = state.status === "ready" ? state.ledger : null;
  if (!ledger) return null;
  return <RatesCard ledger={ledger} />;
}

function RatesCard({ ledger }: { ledger: Ledger }) {
  const transactions = useTransactions().data;
  const locale = useSelector(localeAtom);

  const currencies = useMemo(
    () => rateCurrencies(ledger, transactions ?? []),
    [ledger, transactions],
  );

  const main = ledger.currencyOf(ledger.currency);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_rates()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 type-label font-normal text-muted-foreground">
          <p>{m.settings_rates_current()}</p>
          <p>
            {m.settings_rates_history()}{" "}
            <a
              href={RATES_SOURCE}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md text-foreground underline-offset-4 hover:underline"
            >
              {m.settings_rates_source()}
              <ArrowSquareOutIcon aria-hidden className="size-3.5" />
            </a>
          </p>
          <p>{m.settings_rates_list()}</p>
        </div>
        {currencies.length === 0 ? (
          <p className="text-muted-foreground">
            {m.settings_rates_none({ currency: main.shortTitle })}
          </p>
        ) : (
          <ul className="flex flex-col">
            {currencies.map((instrument) => {
              const quote = exchangeQuote(instrument.id, ledger.currency, ledger.instruments);
              return (
                <li
                  key={instrument.id}
                  className="flex min-h-row-compact flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1"
                >
                  <div className="flex min-w-0 flex-1 basis-32 flex-col">
                    <span className="type-body">
                      <Amount value={quote.quantity} currency={instrument} /> ={" "}
                      <Amount value={quote.value} currency={main} />
                    </span>
                    <span className="type-label font-normal text-muted-foreground">
                      {currencyName(instrument, locale)}
                    </span>
                  </div>
                  {quote.rateDate !== null && (
                    <span className="shrink-0 text-right type-label font-normal text-muted-foreground tabular-nums">
                      {formatDate(isoDate(new Date(quote.rateDate * 1000)), locale)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
