import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { SheetDescription, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { GroupHeader, RowMenu, TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatDate, formatMonth, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatChange } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { convertAtRate, quoteAtRate, SCALE } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { noteOf } from "@aqmoney/core/lib/rates.ts";
import type { RateQuote } from "@aqmoney/core/lib/rates.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { shownTitle } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { bucketMonths, explainExchange } from "../-lib/exchange.ts";
import type { BucketMonth, ExchangeExplanation, FxCurrency, FxTransfer } from "../-lib/exchange.ts";
import { BUCKET_TYPE, savingsFilters, writeOffs } from "../-lib/savings.ts";
import type { SavingsInput, SavingsWriteOff, WaterfallBucket } from "../-lib/savings.ts";
import { FxChart } from "./fx-chart.tsx";
import { bucketLabel } from "./worth-paint.tsx";

// The sheet a waterfall step opens (DESIGN.md, Net worth 3). Every bucket states its total and how
// many transactions are behind it. A bucket made of transactions lists them by month, newest
// first, each month with its subtotal. Exchange-rate change has no transactions of its own, so it
// is explained instead (`explainExchange`): how it is calculated and from which day money counts,
// then a section per currency held (its balance and rate at both ends, the effect, a chart of
// what its money cost against what it is worth, the split between money held all period and
// money moved, and the accounts); then the transfers between savings accounts whose conversion
// left a spread, each opening its transaction; then any rounding. The figures add up to the bar.
// Archived accounts have no transactions either: it lists each account whose leftover balance
// stopped counting after its last transaction, and when.

export function BucketSheetBody({
  bucket,
  input,
  ledger,
  currency,
  hidden,
}: {
  bucket: WaterfallBucket;
  input: SavingsInput;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const fx = useMemo(
    () => (bucket.kind === "exchange-rate" ? explainExchange(input) : null),
    [bucket.kind, input],
  );
  const archived = useMemo(
    () => (bucket.kind === "archived" ? writeOffs(input) : null),
    [bucket.kind, input],
  );
  const months = useMemo(
    () =>
      bucket.kind === "exchange-rate" || bucket.kind === "archived"
        ? []
        : bucketMonths(input, bucket.kind),
    [bucket.kind, input],
  );
  const count = fx ? fx.transfers.length : bucket.transactionIds.length;
  // the search a row opens the transaction list with, so the list shows this sheet's kind of row
  const filters = useMemo((): TransactionFilters => {
    if (bucket.kind === "archived") {
      return {};
    }
    const byId = new Map(input.transactions.map((t) => [t.id, t]));
    const listed = fx
      ? fx.transfers.map((t) => t.transaction)
      : bucket.transactionIds.flatMap((id) => byId.get(id) ?? []);
    return savingsFilters(BUCKET_TYPE[bucket.kind], listed, input.savingsIds, ledger);
  }, [fx, bucket, input, ledger]);
  return (
    <>
      <SheetHeader>
        <SheetTitle>{bucketLabel[bucket.kind]()}</SheetTitle>
        <SheetDescription render={<div />} className="flex flex-wrap items-baseline gap-x-2">
          <ValuedAmount
            value={bucket.value}
            rates={bucket.rates}
            currency={currency}
            signed
            hidden={hidden}
          />
          {!fx && !archived && <span>· {m.savings_transactions_count({ count })}</span>}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">
        {fx ? (
          <Exchange fx={fx} filters={filters} ledger={ledger} currency={currency} hidden={hidden} />
        ) : archived ? (
          <Archived writeOffs={archived} currency={currency} hidden={hidden} />
        ) : months.length === 0 ? (
          <p className="px-3 py-2 text-muted-foreground">{m.savings_bucket_none()}</p>
        ) : (
          <MonthList
            months={months}
            transactions={input.transactions}
            filters={filters}
            ledger={ledger}
            currency={currency}
            hidden={hidden}
          />
        )}
      </div>
    </>
  );
}

function Archived({
  writeOffs: list,
  currency,
  hidden,
}: {
  writeOffs: ReadonlyArray<SavingsWriteOff>;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  return (
    <>
      <p className="px-3 pb-2 type-label font-normal text-muted-foreground">
        {m.savings_archived_how()}
      </p>
      {list.map((w) => (
        <Row key={w.account.id} density="compact">
          <RowContent>
            <RowTitle>{w.account.title}</RowTitle>
            <RowDescription>
              {m.savings_archived_last_used({ date: formatShortDate(w.lastUsed, locale) })}
            </RowDescription>
          </RowContent>
          <RowTrailing>
            <ValuedAmount
              value={w.money}
              rates={noteOf([w])}
              currency={currency}
              signed
              hidden={hidden}
            />
          </RowTrailing>
        </Row>
      ))}
    </>
  );
}

function MonthList({
  months,
  transactions,
  filters,
  ledger,
  currency,
  hidden,
}: {
  months: ReadonlyArray<BucketMonth>;
  transactions: SavingsInput["transactions"];
  filters: TransactionFilters;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  return months.map((group) => (
    <section key={group.month} aria-label={formatMonth(group.month, locale)}>
      <GroupHeader title={formatMonth(group.month, locale)}>
        <Amount
          value={group.total}
          currency={currency}
          tone="muted"
          size="label"
          signed
          hidden={hidden}
        />
      </GroupHeader>
      {group.transactionIds.map((id) => {
        const t = byId.get(id);
        return (
          t && (
            <RowMenu key={id} transaction={t} ledger={ledger}>
              <TransactionRow
                hideAmounts={hidden}
                transaction={t}
                ledger={ledger}
                render={<Link to="/transactions" search={{ open: t.id, ...filters }} />}
              />
            </RowMenu>
          )
        );
      })}
    </section>
  ));
}

function Exchange({
  fx,
  filters,
  ledger,
  currency,
  hidden,
}: {
  fx: ExchangeExplanation;
  filters: TransactionFilters;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  if (fx.currencies.length === 0 && fx.transfers.length === 0) {
    return <p className="px-3 py-2 text-muted-foreground">{m.savings_fx_none()}</p>;
  }
  return (
    <>
      <div className="flex flex-col gap-1 px-3 pb-2 type-label font-normal text-muted-foreground">
        <p>{m.savings_fx_how()}</p>
        <p>{m.savings_fx_counted()}</p>
        <p>
          {m.savings_fx_source({
            from: formatDate(fx.openingDate, locale),
            to: formatDate(fx.closingDate, locale),
          })}
        </p>
      </div>
      {fx.currencies.map((c) => (
        <CurrencySection
          key={c.instrument}
          line={c}
          ledger={ledger}
          currency={currency}
          hidden={hidden}
        />
      ))}
      {fx.transfers.length > 0 && (
        <section aria-label={m.savings_fx_transfers()}>
          <GroupHeader title={m.savings_fx_transfers()}>
            <Amount
              value={fx.transfersTotal}
              currency={currency}
              tone="muted"
              size="label"
              signed
              hidden={hidden}
            />
          </GroupHeader>
          {fx.transfers.map((t) => (
            <TransferLine
              key={t.transaction.id}
              transfer={t}
              filters={filters}
              ledger={ledger}
              currency={currency}
              hidden={hidden}
            />
          ))}
        </section>
      )}
      {/* shown once it reaches half a cent, the smallest a figure here displays */}
      {Math.abs(fx.rounding.units) >= SCALE / 200 && (
        <Row density="compact">
          <RowContent>
            <RowTitle>{m.savings_fx_rounding()}</RowTitle>
          </RowContent>
          <RowTrailing>
            <Amount value={fx.rounding} currency={currency} signed hidden={hidden} />
          </RowTrailing>
        </Row>
      )}
    </>
  );
}

/**
 * One currency, always open: its balance and rate at both ends and its effect, the chart of what its
 * money cost against what it is worth, then the split between money held all period and money
 * moved, and its accounts.
 */
function CurrencySection({
  line,
  ledger,
  currency,
  hidden,
}: {
  line: FxCurrency;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const held = ledger.currencyOf(line.instrument);
  // both ends priced for the same quantity: one unit, or more of a cheap currency ("1 000 ₸")
  const start = quoteAtRate(line.instrument, line.effect.instrument, line.start.rate);
  const end = convertAtRate(start.quantity, line.effect.instrument, line.end.rate);
  const rateDate = (q: RateQuote) =>
    q.rateDate === null
      ? ""
      : q.source === "today" || q.source === "current"
        ? m.savings_fx_today({ date: formatDate(q.rateDate, locale) })
        : formatDate(q.rateDate, locale);

  return (
    <section aria-label={held.shortTitle} className="flex flex-col gap-1 pb-4">
      <Row density="compact" className="items-start">
        <RowContent>
          <RowTitle>{held.shortTitle}</RowTitle>
          <RowDescription className="whitespace-normal">
            {m.savings_fx_balance()}{" "}
            <Amount
              value={line.opening}
              currency={held}
              size="label"
              tone="muted"
              hidden={hidden}
            />
            {" → "}
            <Amount
              value={line.closing}
              currency={held}
              size="label"
              tone="muted"
              hidden={hidden}
            />
          </RowDescription>
          <RowDescription className="whitespace-normal">
            {m.savings_fx_rate()}{" "}
            {start.quantity.units !== SCALE && (
              <>
                <Amount value={start.quantity} currency={held} size="label" tone="muted" /> ={" "}
              </>
            )}
            <Amount value={start.value} currency={currency} size="label" tone="muted" />
            {" → "}
            <Amount value={end} currency={currency} size="label" tone="muted" />
            {` · ${formatChange(line.rateChange, locale, 1)}`}
          </RowDescription>
          <RowDescription className="whitespace-normal">
            {m.savings_fx_rate_dates({ start: rateDate(line.start), end: rateDate(line.end) })}
          </RowDescription>
          {line.currentRate && (
            <RowDescription className="whitespace-normal">
              {m.savings_fx_approximate()}
            </RowDescription>
          )}
        </RowContent>
        <RowTrailing>
          <Amount value={line.effect} currency={currency} signed hidden={hidden} />
        </RowTrailing>
      </Row>
      {line.points.length > 1 && (
        <FxChart
          line={line}
          heldCode={held.shortTitle}
          currency={currency}
          hidden={hidden}
          className="px-3 py-2"
        />
      )}
      <Part label={m.savings_fx_on_held()} value={line.held} currency={currency} hidden={hidden} />
      <Part
        label={m.savings_fx_on_flows()}
        value={line.flows}
        currency={currency}
        hidden={hidden}
      />
      {line.accounts.map((a) => (
        <Row key={a.account.id} density="compact">
          <RowContent>
            <RowTitle>{a.account.title}</RowTitle>
            <RowDescription>
              <Amount value={a.opening} currency={held} size="label" tone="muted" hidden={hidden} />
              {" → "}
              <Amount value={a.closing} currency={held} size="label" tone="muted" hidden={hidden} />
            </RowDescription>
          </RowContent>
          <RowTrailing>
            <Amount value={a.effect} currency={currency} signed hidden={hidden} />
          </RowTrailing>
        </Row>
      ))}
    </section>
  );
}

function Part({
  label,
  value,
  currency,
  hidden,
}: {
  label: string;
  value: Money;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  return (
    <Row density="compact">
      <RowContent>
        <RowDescription className="whitespace-normal type-body">{label}</RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount value={value} currency={currency} tone="muted" signed hidden={hidden} />
      </RowTrailing>
    </Row>
  );
}

function TransferLine({
  transfer: t,
  filters,
  ledger,
  currency,
  hidden,
}: {
  transfer: FxTransfer;
  filters: TransactionFilters;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const title = (id: string | null) => shownTitle(id, ledger) ?? m.tx_unknown_account();
  const { transaction: tx } = t;
  return (
    <Row
      density="compact"
      className="items-start"
      render={<Link to="/transactions" search={{ open: tx.id, ...filters }} />}
    >
      <RowContent>
        <RowTitle>
          {title(tx.outcomeAccount)} → {title(tx.incomeAccount)}
        </RowTitle>
        <RowDescription className="whitespace-normal">
          {formatShortDate(tx.date, locale)} ·{" "}
          <Amount
            value={t.sent}
            currency={ledger.currencyOf(t.sent.instrument)}
            size="label"
            tone="muted"
            hidden={hidden}
          />
          {" → "}
          <Amount
            value={t.received}
            currency={ledger.currencyOf(t.received.instrument)}
            size="label"
            tone="muted"
            hidden={hidden}
          />
        </RowDescription>
        <RowDescription className="whitespace-normal">
          {m.savings_fx_market()}{" "}
          <Amount
            value={t.sentValue.money}
            currency={currency}
            size="label"
            tone="muted"
            hidden={hidden}
          />
          {" → "}
          <Amount
            value={t.receivedValue.money}
            currency={currency}
            size="label"
            tone="muted"
            hidden={hidden}
          />
        </RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount value={t.spread} currency={currency} signed hidden={hidden} />
      </RowTrailing>
    </Row>
  );
}
