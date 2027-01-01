import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { IoCard, IoReceipt, IoRepeat } from "react-icons/io5";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle } from "#/components/row.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardLines,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { shiftName, standoutName } from "@aqmoney/core/insights/insights.ts";
import { daysBefore, useRunway } from "@aqmoney/core/insights/use-insights.ts";
import type { useInsights } from "@aqmoney/core/insights/use-insights.ts";
import { CREDIT_PAYMENTS_COLOR } from "@aqmoney/core/lib/breakdown-items.ts";
import { CREDIT_PAYMENTS_KEY } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { currencyFormat, hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, ratio, roundUnits, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Subject } from "./insights-page.tsx";
import { Runway } from "./runway.tsx";

type Insights = NonNullable<ReturnType<typeof useInsights>>;

/** An amount in a sentence. */
function useMoneyText(ledger: Ledger) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  return (value: Money) =>
    formatMoney(value, ledger.currencyOf(value.instrument), locale, { format });
}

const whole = (value: Money): Money => ({ ...value, units: roundUnits(value.units, 0) });

/** What a finding is about, on the disc it has in a list of transactions; grey for what is no category. */
function Mark({
  tag,
  ledger,
  children = <IoReceipt />,
}: {
  tag: Tag | null | undefined;
  ledger: Ledger;
  children?: React.ReactNode;
}) {
  return tag ? (
    <IconChip color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  ) : (
    <IconChip>{children}</IconChip>
  );
}

/**
 * What there is to say about the money, each subject under its own name: how long it lasts, the categories that moved,
 * side by side, then a row for each of the rest. A press opens the transactions behind one.
 */
export function Findings({ insights, ...subject }: Subject & { insights: Insights }) {
  const { ledger } = subject;
  const locale = useSelector(localeAtom);
  const today = useToday();
  const text = useMoneyText(ledger);
  const { expense, shifts, regular, frequent, standout, days } = insights;
  const runway = useRunway(subject);
  const concealed = useSelector(
    hiddenGroups.atom,
    (groups) => groups.includes("accounts") || groups.includes("savings"),
  );
  const percent = (share: number) => formatPercent(share, locale);
  const usual = sumMoney(
    ledger.currency,
    regular.map((each) => each.amount),
  );
  const paidTo = (payee: string, from: string) => (
    <Link to="/transactions" search={{ payees: [payee], from, to: today }} />
  );

  const findings = [
    ...regular
      .filter((each) => each.before !== null)
      .slice(0, 2)
      .map((each) => (
        <Finding
          key={`price:${each.payee}`}
          ledger={ledger}
          icon={<Mark tag={each.tag} ledger={ledger} />}
          title={
            each.before && each.charged.units < each.before.units
              ? m.insight_price_down({ name: each.payee })
              : m.insight_price_up({ name: each.payee })
          }
          detail={each.before && m.insight_price_was({ amount: text(each.before) })}
          value={each.charged}
          // the old price is in there too
          render={paidTo(each.payee, shiftDate(today, -365))}
        />
      )),
    standout && (
      <Finding
        key="largest"
        ledger={ledger}
        icon={
          <Mark tag={standout.tag} ledger={ledger}>
            {standout.repayment ? <IoCard /> : undefined}
          </Mark>
        }
        title={m.insight_largest({ name: standoutName(standout) })}
        detail={m.insight_largest_detail({
          date: formatShortDate(standout.transaction.date, locale),
          share: percent(ratio(standout.value, expense.total) ?? 0),
        })}
        value={whole(standout.value)}
        render={<Link to="/transactions" search={{ open: standout.transaction.id }} />}
      />
    ),
    frequent && (
      <Finding
        key="frequent"
        ledger={ledger}
        icon={<Mark tag={frequent.tag} ledger={ledger} />}
        title={m.insight_frequent({ name: frequent.payee, count: frequent.count })}
        detail={m.insight_frequent_detail({ amount: text(whole(frequent.average)) })}
        value={whole(frequent.total)}
        render={paidTo(frequent.payee, days.from)}
      />
    ),
    regular.length > 1 && (
      <Sheet key="regular">
        <SheetTrigger
          render={
            <Finding
              ledger={ledger}
              icon={
                <Mark tag={null} ledger={ledger}>
                  <IoRepeat />
                </Mark>
              }
              title={m.insight_regular({ count: regular.length })}
              detail={
                runway
                  ? m.insight_regular_detail({ share: percent(ratio(usual, runway.median) ?? 0) })
                  : null
              }
              value={whole(usual)}
              render={<button type="button" />}
            />
          }
        />
        <SheetContent side="bottom">
          <SheetHeader className="shrink-0">
            <SheetTitle>{m.insight_regular({ count: regular.length })}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
            <CardLines className={LINES}>
              {regular.map(({ payee, tag, date, charged, before }) => (
                <Finding
                  key={payee}
                  ledger={ledger}
                  icon={<Mark tag={tag} ledger={ledger} />}
                  title={payee}
                  detail={[
                    formatShortDate(date, locale),
                    before && m.insight_price_was({ amount: text(before) }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={charged}
                  render={paidTo(payee, shiftDate(today, -365))}
                />
              ))}
            </CardLines>
          </div>
        </SheetContent>
      </Sheet>
    ),
  ].filter(Boolean);
  return (
    <>
      {!concealed && runway && <Runway {...runway} ledger={ledger} />}
      {shifts.length > 0 && days.before && (
        <Card plain>
          <CardHeader>
            <CardTitle>{m.block_changes()}</CardTitle>
            <CardAction className="text-[0.9375rem]/5 text-muted-foreground">
              {m.insights_vs_before({ period: daysBefore(days.before, days.from, locale) })}
            </CardAction>
          </CardHeader>
          <CardContent
            data-hscroll=""
            className="-mx-(--page-gutter) flex gap-2.5 overflow-x-auto px-(--page-gutter) [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {shifts.slice(0, CARDS).map((shift) => (
              <Moved key={shift.key} shift={shift} days={days} ledger={ledger} />
            ))}
          </CardContent>
        </Card>
      )}
      {findings.length > 0 && (
        <Card plain>
          <CardHeader>
            <CardTitle>{m.insights_title()}</CardTitle>
          </CardHeader>
          <CardLines className={LINES}>{findings}</CardLines>
        </Card>
      )}
    </>
  );
}

const CARDS = 6;
/** From where a row's text starts. */
const LINES = "[--line-from:--spacing(18)]";

/** A category that moved: by how much, and its weeks or months of the period before and of this one. */
function Moved({
  shift,
  days,
  ledger,
}: {
  shift: Insights["shifts"][number];
  days: Insights["days"];
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const tag = ledger.tagsById.get(shift.key);
  const repayments = shift.key === CREDIT_PAYMENTS_KEY;
  const top = Math.max(1, ...shift.parts.map((part) => part.amount));
  const color = tag
    ? categoryColor(tag, ledger.tagsById)
    : repayments
      ? CREDIT_PAYMENTS_COLOR
      : "var(--foreground)";
  const face = (
    <>
      <span className="flex items-center justify-between">
        <Mark tag={tag} ledger={ledger}>
          {repayments ? <IoCard /> : undefined}
        </Mark>
        {shift.change !== null && (
          <span className="text-[0.9375rem]/5 font-medium text-muted-foreground tabular-nums">
            {formatChange(shift.change, locale)}
          </span>
        )}
      </span>
      <span className="truncate pt-2.5 text-[0.9375rem]/5 text-muted-foreground">
        {shiftName(shift.key, ledger.tagsById)}
      </span>
      <Amount
        value={shift.delta}
        currency={ledger.currencyOf(shift.delta.instrument)}
        size="inherit"
        signed
        whole
        className="text-xl/6.25 font-semibold"
      />
      <span aria-hidden className="flex h-11 items-end gap-1 pt-3">
        {shift.parts.map((part, index) => (
          <span
            key={index}
            className="min-h-0.75 flex-1 rounded-sm bg-selected"
            // the runtime values: how much of the largest part it is, in the category's colour for this period
            style={{
              height: `${(part.amount / top) * 100}%`,
              background: part.now ? color : undefined,
            }}
          />
        ))}
      </span>
    </>
  );
  const card = "flex w-41 shrink-0 flex-col rounded-panel bg-card p-3.5";
  // repayments have no filter of their own
  return tag ? (
    <Link
      to="/transactions"
      search={{ categories: [tag.id], from: days.from, to: days.to }}
      className={`${card} active:opacity-60`}
    >
      {face}
    </Link>
  ) : (
    <div className={card}>{face}</div>
  );
}

function Finding({
  icon,
  title,
  detail,
  value,
  ledger,
  ...props
}: Omit<React.ComponentProps<typeof Row>, "title" | "value"> & {
  icon: React.ReactNode;
  title: string;
  detail: string | null;
  value: Money;
  ledger: Ledger;
}) {
  return (
    <Row className="rounded-none px-4 py-2" {...props}>
      {icon}
      <RowContent>
        <RowTitle>{title}</RowTitle>
        {detail && <RowDescription className="whitespace-normal">{detail}</RowDescription>}
      </RowContent>
      <Amount value={value} currency={ledger.currencyOf(value.instrument)} className="shrink-0" />
    </Row>
  );
}
