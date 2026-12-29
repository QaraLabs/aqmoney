import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useSelector } from "@tanstack/react-store";

import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyFormat, hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate, formatDayRange, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, ratio, roundUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { dateOf, monthStart } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { CardOf, WrappedCard, YearWrapped } from "../-lib/wrapped.ts";
import {
  BLOOM,
  BloomArt,
  CategoriesArt,
  CityArt,
  CoinsArt,
  coinWorth,
  CoverArt,
  PilesArt,
  RidgeArt,
  TagArt,
  VisitsArt,
} from "./wrapped-art.tsx";

// The cards of Year Wrapped: one sentence as large as the screen takes, with what it is about in the
// poster's accent, a line of exact facts under it, and a picture of the same data over the rest of
// the screen (wrapped-art.tsx).

export function PosterCard({
  say,
  accent,
  facts = [],
  legend,
  art,
  backdrop,
}: {
  /** The sentence, and the words in it that take the accent. */
  say: string;
  accent?: string;
  facts?: ReadonlyArray<string | null>;
  /** What the picture's colours are, where the words do not say. */
  legend?: ReadonlyArray<{ readonly color: string; readonly label: string }>;
  art?: React.ReactNode;
  /** A picture that runs to the edges of the screen, behind the words. */
  backdrop?: React.ReactNode;
}) {
  const shown = facts.filter((fact) => fact !== null);
  return (
    <>
      {backdrop}
      <div className="flex min-h-0 flex-1 flex-col gap-6 px-5 pt-2 sm:px-10 sm:pt-10 lg:gap-10 lg:px-16">
        <div className="relative flex shrink-0 animate-in flex-col gap-3 duration-500 fade-in-0 slide-in-from-bottom-6 motion-reduce:animate-none sm:pr-40 lg:max-w-[62vw] lg:gap-4 lg:pr-0">
          <DialogPrimitive.Title className="type-poster text-balance">
            <Say text={say} accent={accent} />
          </DialogPrimitive.Title>
          {shown.length > 0 && (
            <p className="flex flex-col gap-1 type-title text-muted-foreground lg:flex-row lg:flex-wrap lg:gap-x-8 lg:type-headline lg:font-medium">
              {shown.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            </p>
          )}
          {legend && (
            <ul className="flex flex-wrap gap-x-5 gap-y-1 type-body text-muted-foreground">
              {legend.map(({ color, label }) => (
                <li key={label} className="flex items-center gap-2">
                  <ChartSwatch color={color} shape="block" />
                  {label}
                </li>
              ))}
            </ul>
          )}
        </div>
        {art && <div className="flex min-h-0 flex-1 items-end">{art}</div>}
      </div>
    </>
  );
}

/** A sentence with one part of it in the accent. Each language puts that part where it belongs. */
function Say({ text, accent }: { text: string; accent?: string }) {
  const at = accent ? text.indexOf(accent) : -1;
  if (!accent || at < 0) {
    return text;
  }
  return (
    <>
      {text.slice(0, at)}
      <span className="break-words text-(--poster-accent)">{accent}</span>
      {text.slice(at + accent.length)}
    </>
  );
}

const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

const abs = (value: Money): Money => ({ ...value, units: Math.abs(value.units) });

export const weekdayName = (date: string, locale: string) =>
  capitalize(dateFormat(locale, { weekday: "long" }).format(dateOf(date)), locale);

/** A month without its year, which the whole show is about; `initial` where names have no room. */
export const monthName = (month: Month, locale: string, length: "long" | "short" | "initial") => {
  const name = dateFormat(locale, { month: length === "initial" ? "long" : length }).format(
    monthStart(month),
  );
  return capitalize(length === "initial" ? name.slice(0, 1) : name, locale);
};

/** Writes an amount; `whole` leaves the minor units out, for a figure read at a glance. */
export function useWriteMoney(ledger: Ledger) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  return (value: Money, { whole = false, signed = false } = {}) =>
    formatMoney(
      whole ? { ...value, units: roundUnits(value.units, 0) } : value,
      ledger.currencyOf(value.instrument),
      locale,
      { format, sign: signed ? "always" : "negative" },
    );
}

/** Whether a group that net worth counts is hidden on this device, so no figure or line may show it. */
export function useWorthHidden(card: CardOf<"worth"> | undefined) {
  const hidden = useSelector(hiddenGroups.atom);
  return ACCOUNT_GROUPS.some(
    (group) =>
      hidden.includes(group) &&
      [card?.opening, card?.closing].some((worth) => (worth?.byGroup.get(group)?.units ?? 0) !== 0),
  );
}

const comparedWith = ({ year, partial }: YearWrapped) =>
  partial
    ? m.wrapped_compared_days({ year: String(year - 1) })
    : m.wrapped_compared({ year: String(year - 1) });

export function CoverCard({ year }: { year: number }) {
  return (
    <PosterCard
      say={m.wrapped_say_cover({ year: String(year) })}
      accent={String(year)}
      art={<CoverArt />}
    />
  );
}

export function WrappedCardBody({
  card,
  wrapped,
  ledger,
}: {
  card: WrappedCard;
  wrapped: YearWrapped;
  ledger: Ledger;
}) {
  switch (card.kind) {
    case "total":
      return <TotalCard card={card} wrapped={wrapped} ledger={ledger} />;
    case "bloom":
      return <BloomCard card={card} ledger={ledger} />;
    case "category":
      return <CategoryCard card={card} wrapped={wrapped} ledger={ledger} />;
    case "payee":
      return <PayeeCard card={card} ledger={ledger} />;
    case "purchase":
      return <PurchaseCard card={card} ledger={ledger} />;
    case "months":
      return <MonthsCard card={card} ledger={ledger} />;
    case "habits":
      return <HabitsCard card={card} />;
    case "worth":
      return <WorthCard card={card} ledger={ledger} />;
  }
}

function TotalCard({
  card,
  wrapped,
  ledger,
}: {
  card: CardOf<"total">;
  wrapped: YearWrapped;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { income, expense, kept, incomeChange, expenseChange } = card;
  const share = ratio(kept, income);
  const over = kept.units < 0;
  const accent =
    over || share === null ? write(abs(kept), { whole: true }) : formatPercent(share, locale);
  const changed = (label: string, change: number | null) =>
    change === null ? null : `${label} ${formatChange(change, locale)}`;
  const changes = [
    changed(m.wrapped_earned(), incomeChange),
    changed(m.wrapped_spent(), expenseChange),
  ].filter((change) => change !== null);
  return (
    <PosterCard
      say={
        over
          ? m.wrapped_say_over({ amount: accent })
          : kept.units === 0
            ? m.wrapped_even()
            : m.wrapped_say_kept({ share: accent })
      }
      accent={accent}
      facts={changes.length > 0 ? [comparedWith(wrapped), ...changes] : []}
      art={
        <PilesArt
          piles={[
            {
              id: "earned" as const,
              money: income,
              value: write(income, { whole: true }),
              label: m.wrapped_earned(),
            },
            {
              id: "spent" as const,
              money: expense,
              value: write(expense, { whole: true }),
              label: m.wrapped_spent(),
            },
            {
              id: "kept" as const,
              money: kept,
              value: write(kept, { whole: true }),
              label: m.wrapped_kept(),
            },
          ].filter(({ money }) => money.units > 0)}
        />
      }
    />
  );
}

function BloomCard({ card, ledger }: { card: CardOf<"bloom">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { all, whole, kept, best } = card;
  return (
    <PosterCard
      say={
        kept === whole
          ? m.wrapped_say_bloom_all()
          : m.wrapped_say_bloom({ count: String(kept), total: String(whole) })
      }
      accent={kept === whole ? m.wrapped_say_bloom_every() : String(kept)}
      facts={[
        m.wrapped_bloom_best({
          month: monthName(best.month, locale, "long"),
          amount: write(subtractMoney(best.income, best.expense), { whole: true }),
        }),
      ]}
      legend={[
        { color: "var(--poster-accent)", label: m.overview_income() },
        { color: BLOOM.spent, label: m.overview_expenses() },
        ...(all.some(({ income, expense }) => expense.units > income.units)
          ? [{ color: BLOOM.over, label: m.wrapped_bloom_over() }]
          : []),
      ]}
      art={<BloomArt months={all} monthName={(month) => monthName(month, locale, "short")} />}
    />
  );
}

function CategoryCard({
  card,
  wrapped,
  ledger,
}: {
  card: CardOf<"category">;
  wrapped: YearWrapped;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { tag, total, share, previousShare } = card;
  return (
    <PosterCard
      say={m.wrapped_say_category({ category: tag.title, share: formatPercent(share, locale) })}
      accent={tag.title}
      facts={[
        `${m.wrapped_spent()} ${write(total)}`,
        previousShare === null
          ? null
          : `${m.wrapped_category_before({ year: String(wrapped.year - 1) })} ${formatPercent(previousShare, locale)}`,
      ]}
      art={<CategoriesArt card={card} ledger={ledger} locale={locale} />}
    />
  );
}

function PayeeCard({ card, ledger }: { card: CardOf<"payee">; ledger: Ledger }) {
  const write = useWriteMoney(ledger);
  return (
    <PosterCard
      say={m.wrapped_say_payee({ payee: card.payee, count: card.visits })}
      accent={card.payee}
      facts={[
        `${m.wrapped_spent()} ${write(card.total)}`,
        `${m.wrapped_average()} ${write(card.average)}`,
      ]}
      art={<VisitsArt visits={card.visits} />}
    />
  );
}

function PurchaseCard({ card, ledger }: { card: CardOf<"purchase">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { purchase, payee, tag, times } = card;
  const amount = write(purchase.value, { whole: true });
  return (
    <PosterCard
      say={m.wrapped_say_purchase({ amount })}
      accent={amount}
      facts={[times > 1 ? m.wrapped_times({ count: times }) : null]}
      art={
        <TagArt times={times}>
          <div className="flex flex-col gap-1 text-center">
            <p className="type-headline break-words">{payee ?? tag?.title ?? m.tx_no_category()}</p>
            <p className="type-title font-medium opacity-70">{formatDate(purchase.date, locale)}</p>
          </div>
          <p className="border-t-2 border-dashed border-background/40 pt-5 text-center type-headline tabular-nums">
            {write(purchase.value)}
          </p>
          {payee && tag && <p className="text-center font-medium opacity-70">{tag.title}</p>}
        </TagArt>
      }
    />
  );
}

function MonthsCard({ card, ledger }: { card: CardOf<"months">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { busiest, quietest } = card;
  const name = monthName(busiest.month, locale, "long");
  const worth = coinWorth(busiest.total.units);
  return (
    <PosterCard
      say={m.wrapped_say_months({ month: name })}
      accent={name}
      facts={[
        `${m.wrapped_spent()} ${write(busiest.total)}`,
        `${m.wrapped_quietest({ month: monthName(quietest.month, locale, "long") })}, ${write(quietest.total)}`,
        m.wrapped_coin({ amount: write({ ...busiest.total, units: worth }) }),
      ]}
      art={
        <CoinsArt
          card={card}
          worth={worth}
          monthName={(month, wide) => monthName(month, locale, wide ? "short" : "initial")}
        />
      }
    />
  );
}

function HabitsCard({ card }: { card: CardOf<"habits"> }) {
  const locale = useSelector(localeAtom);
  const { weekday, purchases, quiet } = card;
  const name = weekdayName(weekday, locale);
  return (
    <PosterCard
      say={m.wrapped_say_weekday({ weekday: name })}
      accent={name}
      facts={[
        `${m.wrapped_weekday_count()}: ${purchases}`,
        quiet &&
          `${m.wrapped_quiet_run()}: ${m.wrapped_days({ count: quiet.days })}, ${formatDayRange(quiet.from, quiet.to, locale)}`,
      ]}
      art={<CityArt card={card} />}
    />
  );
}

function WorthCard({ card, ledger }: { card: CardOf<"worth">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const write = useWriteMoney(ledger);
  const { opening, closing, change, savings } = card;
  const amount = write(abs(change), { whole: true });
  return (
    <PosterCard
      say={
        change.units > 0 ? m.wrapped_say_worth_up({ amount }) : m.wrapped_say_worth_down({ amount })
      }
      accent={amount}
      facts={[
        ...[opening, closing].map(
          (worth) =>
            `${m.wrapped_worth_on({ date: formatShortDate(worth.date, locale) })}: ${write(worth.total)}`,
        ),
        savings &&
          `${m.accounts_group_savings()} ${write(savings, { signed: savings.units !== 0 })}`,
      ]}
      backdrop={<RidgeArt path={card.path} />}
    />
  );
}
