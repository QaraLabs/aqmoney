import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ImageIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useId, useState } from "react";

import { Amount, type AmountProps } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Label } from "#/components/ui/label.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { currencyFormat, hiddenGroups } from "#/lib/device-preferences.ts";
import { downloadFile } from "#/lib/download.ts";
import { formatDate, formatDayRange, formatShortDate } from "#/lib/format-date.ts";
import { formatChange, formatPercent } from "#/lib/format-percent.ts";
import { dateFormat } from "#/lib/intl.ts";
import { localeAtom } from "#/lib/locale.ts";
import { formatMoney, ratio, roundUnits, type Money } from "#/lib/money.ts";
import { dateOf, monthStart, type Month } from "#/lib/month.ts";
import { ACCOUNT_GROUPS } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import { drawSummary } from "../-lib/summary-image.ts";
import type { CardOf, WrappedCard, YearWrapped } from "../-lib/wrapped.ts";
import {
  CategoriesArt,
  DaysArt,
  KeptArt,
  MonthsArt,
  OrnamentArt,
  ReceiptArt,
  VisitsArt,
  WorthArt,
} from "./wrapped-art.tsx";

// The cards of Year Wrapped: a line, one figure or name as large as the screen takes, the few facts
// behind it, and a picture drawn from the same data (wrapped-art.tsx): beside the words, or under
// them on a narrow screen. A card about a category is tinted with its colour, one about money kept
// or net worth with what it means; the rest are plain.

function CardFrame({
  headline,
  tint,
  art,
  backdrop,
  children,
}: {
  headline: string;
  /** A CSS colour the card is washed with. */
  tint?: string | undefined;
  art?: React.ReactNode;
  /** A picture across the foot of the screen, behind the words, which keep to the top. */
  backdrop?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      {tint && (
        <span
          aria-hidden
          // the whole screen, under the bar too
          className="absolute inset-0 -z-10 opacity-12"
          style={{ background: tint }}
        />
      )}
      {backdrop}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6 sm:px-12">
        <div
          className={cn(
            "mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-8",
            backdrop ? "mt-[4dvh] lg:mt-[8dvh]" : "my-auto",
            art && "lg:grid-cols-2",
          )}
        >
          <div className="flex min-w-0 animate-in flex-col gap-4 duration-500 fade-in-0 slide-in-from-bottom-6 motion-reduce:animate-none sm:gap-6">
            <DialogPrimitive.Title className="type-headline text-balance">
              {headline}
            </DialogPrimitive.Title>
            {children}
          </div>
          {art && <div className="flex min-w-0 items-center justify-center">{art}</div>}
        </div>
      </div>
    </>
  );
}

function Poster({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("type-poster text-balance break-words", className)} {...props} />;
}

function Facts(props: React.ComponentProps<"dl">) {
  return <dl className="flex max-w-lg flex-col gap-2 pt-2 sm:pt-4" {...props} />;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 type-title font-normal">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  );
}

/** The large figure, in whole units: a poster is read at a glance, and the facts are exact. */
function PosterAmount({
  value,
  ledger,
  ...props
}: Omit<AmountProps, "currency"> & { ledger: Ledger }) {
  return (
    <Poster>
      <Amount
        value={{ ...value, units: roundUnits(value.units, 0) }}
        currency={ledger.currencyOf(value.instrument)}
        size="poster"
        {...props}
      />
    </Poster>
  );
}

const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** A month without its year, which every card already shows. */
const monthName = (month: Month, locale: string) =>
  capitalize(dateFormat(locale, { month: "long" }).format(monthStart(month)), locale);

const abs = (value: Money): Money => ({ ...value, units: Math.abs(value.units) });

/** Whether net worth, and savings alone, are dots: a group in them is hidden on this device. */
function useConcealed(card: CardOf<"worth"> | undefined) {
  const hidden = useSelector(hiddenGroups.atom);
  const holds = (group: (typeof ACCOUNT_GROUPS)[number]) =>
    [card?.opening, card?.closing].some((worth) => (worth?.byGroup.get(group)?.units ?? 0) !== 0);
  return {
    worth: ACCOUNT_GROUPS.some((group) => hidden.includes(group) && holds(group)),
    savings: hidden.includes("savings"),
  };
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

export function CoverCard({ year }: { year: number }) {
  return (
    <CardFrame headline={m.wrapped_cover()} art={<OrnamentArt />}>
      <Poster>{year}</Poster>
      <p className="text-muted-foreground">{m.wrapped_cover_hint()}</p>
    </CardFrame>
  );
}

const comparedWith = ({ year, partial }: YearWrapped) =>
  partial
    ? m.wrapped_compared_days({ year: String(year - 1) })
    : m.wrapped_compared({ year: String(year - 1) });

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
  const { income, expense, kept, incomeChange, expenseChange } = card;
  const currency = ledger.currencyOf(kept.instrument);
  const keptShare = ratio(kept, income);
  const changed = (change: number | null) =>
    change !== null && (
      <span className="text-muted-foreground"> · {formatChange(change, locale)}</span>
    );
  return (
    <CardFrame
      headline={
        kept.units > 0
          ? m.wrapped_you_kept()
          : kept.units < 0
            ? m.wrapped_overspent()
            : m.wrapped_even()
      }
      tint={kept.units > 0 ? "var(--income)" : kept.units < 0 ? "var(--negative)" : undefined}
      art={<KeptArt card={card} />}
    >
      <PosterAmount
        value={abs(kept)}
        ledger={ledger}
        tone={kept.units < 0 ? "negative" : "plain"}
      />
      <Facts>
        <Fact label={m.wrapped_earned()}>
          <Amount value={income} currency={currency} tone="income" size="title" />
          {changed(incomeChange)}
        </Fact>
        <Fact label={m.wrapped_spent()}>
          <Amount value={expense} currency={currency} size="title" />
          {changed(expenseChange)}
        </Fact>
        {keptShare !== null && kept.units > 0 && (
          <Fact label={m.wrapped_kept_share()}>{formatPercent(keptShare, locale)}</Fact>
        )}
      </Facts>
      {(incomeChange !== null || expenseChange !== null) && (
        <p className="text-muted-foreground">{comparedWith(wrapped)}</p>
      )}
    </CardFrame>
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
  return (
    <CardFrame
      headline={m.wrapped_category()}
      tint={categoryColor(card.tag, ledger.tagsById)}
      art={<CategoriesArt card={card} ledger={ledger} />}
    >
      <Poster>{card.tag.title}</Poster>
      <Facts>
        <Fact label={m.wrapped_spent()}>
          <Amount
            value={card.total}
            currency={ledger.currencyOf(card.total.instrument)}
            size="title"
          />
        </Fact>
        <Fact label={m.wrapped_category_share()}>{formatPercent(card.share, locale)}</Fact>
        {card.previousShare !== null && (
          <Fact label={m.wrapped_category_before({ year: String(wrapped.year - 1) })}>
            {formatPercent(card.previousShare, locale)}
          </Fact>
        )}
      </Facts>
      {card.previousShare !== null && wrapped.partial && (
        <p className="text-muted-foreground">{comparedWith(wrapped)}</p>
      )}
    </CardFrame>
  );
}

function PayeeCard({ card, ledger }: { card: CardOf<"payee">; ledger: Ledger }) {
  const currency = ledger.currencyOf(card.total.instrument);
  return (
    <CardFrame headline={m.wrapped_payee()} art={<VisitsArt visits={card.visits} />}>
      <Poster>{card.payee}</Poster>
      <Facts>
        <Fact label={m.wrapped_visits()}>{card.visits}</Fact>
        <Fact label={m.wrapped_spent()}>
          <Amount value={card.total} currency={currency} size="title" />
        </Fact>
        <Fact label={m.wrapped_average()}>
          <Amount value={card.average} currency={currency} size="title" />
        </Fact>
      </Facts>
    </CardFrame>
  );
}

function PurchaseCard({ card, ledger }: { card: CardOf<"purchase">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const { purchase, payee, tag, times } = card;
  const name = payee ?? tag?.title;
  return (
    <CardFrame
      headline={m.wrapped_purchase()}
      tint={tag ? categoryColor(tag, ledger.tagsById) : undefined}
      art={
        <ReceiptArt>
          <div className="flex flex-col gap-1 text-center">
            <p className="type-title break-words">{name}</p>
            <p className="type-label text-muted-foreground">{formatDate(purchase.date, locale)}</p>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t border-dashed border-input pt-4">
            <span className="min-w-0 truncate">{tag?.title ?? m.tx_no_category()}</span>
            <Amount
              value={purchase.value}
              currency={ledger.currencyOf(purchase.value.instrument)}
            />
          </div>
        </ReceiptArt>
      }
    >
      <PosterAmount value={purchase.value} ledger={ledger} />
      {times > 1 && <p className="type-title font-normal">{m.wrapped_times({ count: times })}</p>}
    </CardFrame>
  );
}

function MonthsCard({ card, ledger }: { card: CardOf<"months">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const { busiest, quietest } = card;
  const currency = ledger.currencyOf(busiest.total.instrument);
  return (
    <CardFrame headline={m.wrapped_busiest()} art={<MonthsArt card={card} />}>
      <Poster>{monthName(busiest.month, locale)}</Poster>
      <Facts>
        <Fact label={m.wrapped_spent()}>
          <Amount value={busiest.total} currency={currency} size="title" />
        </Fact>
        <Fact label={m.wrapped_quietest({ month: monthName(quietest.month, locale) })}>
          <Amount value={quietest.total} currency={currency} size="title" />
        </Fact>
      </Facts>
    </CardFrame>
  );
}

function HabitsCard({ card }: { card: CardOf<"habits"> }) {
  const locale = useSelector(localeAtom);
  const { weekday, purchases, quiet } = card;
  const name = dateFormat(locale, { weekday: "long" }).format(dateOf(weekday));
  return (
    <CardFrame headline={m.wrapped_weekday()} art={<DaysArt card={card} />}>
      <Poster>{capitalize(name, locale)}</Poster>
      <Facts>
        <Fact label={m.wrapped_weekday_count()}>{purchases}</Fact>
        {quiet && (
          <Fact label={m.wrapped_quiet_run()}>
            {m.wrapped_days({ count: quiet.days })}
            <span className="text-muted-foreground">
              {" · "}
              {formatDayRange(quiet.from, quiet.to, locale)}
            </span>
          </Fact>
        )}
      </Facts>
    </CardFrame>
  );
}

function WorthCard({ card, ledger }: { card: CardOf<"worth">; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const concealed = useConcealed(card);
  const { opening, closing, change, savings } = card;
  const currency = ledger.currencyOf(change.instrument);
  const grew = change.units > 0;
  return (
    <CardFrame
      // hidden, neither the words nor the colour say which way it went
      headline={
        concealed.worth
          ? m.wrapped_worth_changed()
          : grew
            ? m.wrapped_worth_up()
            : m.wrapped_worth_down()
      }
      // hidden, the line would draw what the dots hide
      backdrop={concealed.worth ? undefined : <WorthArt path={card.path} grew={grew} />}
    >
      <PosterAmount value={abs(change)} ledger={ledger} hidden={concealed.worth} />
      <Facts>
        {[opening, closing].map((worth) => (
          <Fact
            key={worth.date}
            label={m.wrapped_worth_on({ date: formatShortDate(worth.date, locale) })}
          >
            <Amount
              value={worth.total}
              currency={currency}
              size="title"
              tone={!concealed.worth && worth.total.units < 0 ? "negative" : "plain"}
              hidden={concealed.worth}
            />
          </Fact>
        ))}
        {savings && (
          <Fact label={m.accounts_group_savings()}>
            <Amount
              value={savings}
              currency={currency}
              size="title"
              signed={savings.units !== 0}
              hidden={concealed.savings}
            />
          </Fact>
        )}
      </Facts>
    </CardFrame>
  );
}

/** The main figures together, and the card as a picture, drawn here and sent nowhere. */
export function SummaryCard({ wrapped, ledger }: { wrapped: YearWrapped; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const [hideAmounts, setHideAmounts] = useState(false);
  const switchId = useId();
  const find = <K extends WrappedCard["kind"]>(kind: K) =>
    wrapped.cards.find((card): card is CardOf<K> => card.kind === kind);
  const [total, category, payee, worth] = [
    find("total"),
    find("category"),
    find("payee"),
    find("worth"),
  ];
  const concealed = useConcealed(worth);

  const rows: { label: string; value: Money | string; signed?: boolean; hidden?: boolean }[] = [];
  if (total) {
    rows.push(
      { label: m.wrapped_earned(), value: total.income },
      { label: m.wrapped_spent(), value: total.expense },
      { label: m.wrapped_kept(), value: total.kept },
    );
  }
  if (category) rows.push({ label: m.wrapped_top_category(), value: category.tag.title });
  if (payee) rows.push({ label: m.wrapped_payee(), value: payee.payee });
  if (worth) {
    rows.push({
      label: m.block_net_worth(),
      value: worth.change,
      signed: true,
      hidden: concealed.worth,
    });
  }

  const title = m.wrapped_summary({ year: String(wrapped.year) });
  const save = async () => {
    try {
      const image = await drawSummary(
        title,
        rows.map(({ label, value, signed, hidden }) => ({
          label,
          value:
            typeof value === "string"
              ? value
              : hidden || hideAmounts
                ? "••••"
                : formatMoney(value, ledger.currencyOf(value.instrument), locale, {
                    format,
                    sign: signed ? "always" : "negative",
                  }),
        })),
      );
      downloadFile(`aqmoney-${wrapped.year}.png`, image, "image/png");
    } catch {
      toast.add({ title: m.wrapped_save_failed(), type: "error" });
    }
  };

  return (
    <CardFrame headline={title}>
      <dl className="flex flex-col gap-3 sm:gap-4">
        {rows.map(({ label, value, signed, hidden }) => (
          <div
            key={label}
            className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-border pb-3 sm:pb-4"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 type-headline break-words">
              {typeof value === "string" ? (
                value
              ) : (
                <Amount
                  value={value}
                  currency={ledger.currencyOf(value.instrument)}
                  size="headline"
                  signed={signed ?? false}
                  hidden={hideAmounts || (hidden ?? false)}
                />
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-4">
        <Label htmlFor={switchId} className="flex items-center gap-3">
          <Switch id={switchId} checked={hideAmounts} onCheckedChange={setHideAmounts} />
          {m.wrapped_hide_amounts()}
        </Label>
        <Button onClick={() => void save()}>
          <ImageIcon data-icon="inline-start" />
          {m.wrapped_save_image()}
        </Button>
      </div>
    </CardFrame>
  );
}
