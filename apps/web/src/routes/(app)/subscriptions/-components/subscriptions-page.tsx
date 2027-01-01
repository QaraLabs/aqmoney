import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { IoAdd, IoChevronDown, IoChevronForward } from "react-icons/io5";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { StatCards, StatCard, StatLabel, StatValue } from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardAction,
} from "#/components/ui/card.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { SubscriptionChoice } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import type { Subscription } from "@aqmoney/core/subscriptions/subscriptions.ts";
import {
  addSubscriptions,
  markSubscription,
  priceHistory,
  subscriptionDetail,
  useSubscriptions,
} from "@aqmoney/core/subscriptions/use-subscriptions.ts";
import { LabPage } from "../../-components/lab-page.tsx";
import type { LabData } from "../../-components/lab-page.tsx";
import { PurchasePicker } from "../../-components/purchase-picker.tsx";

const route = getRouteApi("/(app)/subscriptions/");

export function SubscriptionsPage() {
  return <LabPage title={m.nav_subscriptions()} content={Subscriptions} />;
}

function Subscriptions({ ledger, base, today }: LabData) {
  const [adding, setAdding] = useState(false);
  const { open } = route.useSearch();
  const data = useSubscriptions({ ledger, base });
  if (!data) {
    return <RowsSkeleton count={5} />;
  }
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{m.sub_cost()}</CardTitle>
          <CardAction>
            <Button size="sm" onClick={() => setAdding(true)}>
              <IoAdd />
              {m.sub_add()}
            </Button>
          </CardAction>
          <CardDescription>{m.sub_explain()}</CardDescription>
        </CardHeader>
        <CardContent>
          {data.counted && (
            <StatCards>
              <StatCard>
                <StatLabel>{m.sub_annual()}</StatLabel>
                <StatValue>
                  <ValuedAmount
                    size="headline"
                    value={data.annual}
                    rates={data.annualRates}
                    currency={base}
                  />
                </StatValue>
              </StatCard>
              <StatCard>
                <StatLabel>{m.sub_paid()}</StatLabel>
                <StatValue>
                  <ValuedAmount
                    size="headline"
                    value={data.paid}
                    rates={data.paidRates}
                    currency={base}
                  />
                </StatValue>
              </StatCard>
              <StatCard>
                <StatLabel>{m.sub_missing()}</StatLabel>
                <StatValue>{data.unplanned}</StatValue>
              </StatCard>
            </StatCards>
          )}
        </CardContent>
      </Card>
      {data.items.length === 0 && (
        <Card>
          <CardContent className="type-body text-muted-foreground">{m.sub_empty()}</CardContent>
        </Card>
      )}
      {data.groups.map((group) => (
        <Card key={group.title()}>
          <CardHeader>
            <CardTitle>{group.title()}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="list-bleed">
              {group.items.map((item) => {
                const expanded = open === item.id || item.history.some((t) => t.id === open);
                const Chevron = expanded ? IoChevronDown : IoChevronForward;
                return (
                  <div key={item.key}>
                    <Row
                      selected={expanded}
                      render={
                        <Link
                          to="/subscriptions"
                          aria-expanded={expanded}
                          search={(prev) => ({ ...prev, open: expanded ? undefined : item.id })}
                        />
                      }
                    >
                      <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <RowContent>
                        <RowTitle>{item.payee}</RowTitle>
                        <RowDescription className="max-sm:whitespace-normal">
                          {subscriptionDetail(item, getLocale())}
                        </RowDescription>
                      </RowContent>
                      <RowTrailing>
                        <Amount
                          value={item.price}
                          currency={ledger.currencyOf(item.price.instrument)}
                        />
                        {item.unexpected && (
                          <span className="type-label text-caution">{m.sub_charged_again()}</span>
                        )}
                        {(item.status === "active" || item.status === "suggested") &&
                          !item.marker && (
                            <span className="type-label text-muted-foreground">
                              {m.sub_missing()}
                            </span>
                          )}
                      </RowTrailing>
                    </Row>
                    {expanded && <SubscriptionDetails item={item} ledger={ledger} today={today} />}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ))}
      <p className="type-label text-muted-foreground max-sm:py-4">{m.lab_local()}</p>
      {adding && (
        <PurchasePicker
          title={m.sub_pick()}
          ledger={ledger}
          transactions={data.purchases()}
          onClose={() => setAdding(false)}
          onSave={(ids) => {
            const picked = new Set(ids);
            addSubscriptions(
              data.purchases().filter((t) => picked.has(t.id)),
              ledger,
              today,
            );
          }}
        />
      )}
    </>
  );
}

function SubscriptionDetails({
  item,
  ledger,
  today,
}: {
  item: Subscription;
  ledger: Ledger;
  today: string;
}) {
  const change = (status: SubscriptionChoice["status"]) => markSubscription(item, status, today);
  const [limit, setLimit] = useState(12);
  return (
    <div className="flex flex-col gap-3 px-3 pt-3 pb-6">
      <div className="flex flex-wrap items-center gap-2">
        {item.status === "suggested" && (
          <Button size="sm" onClick={() => change("active")}>
            {m.sub_confirm()}
          </Button>
        )}
        {item.marker ? (
          <Button
            size="sm"
            variant="secondary"
            role="link"
            nativeButton={false}
            render={
              <Link to="/schedule" search={{ plan: item.marker.reminder, day: item.marker.date }} />
            }
          >
            {m.nav_schedule()}
          </Button>
        ) : (
          item.status === "active" && (
            <Button
              size="sm"
              variant="secondary"
              role="link"
              nativeButton={false}
              render={
                <Link
                  to="/schedule"
                  search={{
                    plan: "new",
                    copy: item.id,
                    yearly: item.yearly ? true : undefined,
                    day: item.nextDate < today ? today : item.nextDate,
                  }}
                />
              }
            >
              {m.sub_plan()}
            </Button>
          )
        )}
        {item.status === "active" || item.status === "suggested" ? (
          <>
            {item.status === "active" && (
              <Button size="sm" variant="ghost" onClick={() => change("cancelled")}>
                {m.sub_mark_cancelled()}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => change("ignored")}>
              {m.sub_ignore()}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => change("active")}>
            {m.sub_restore()}
          </Button>
        )}
      </div>
      {(item.status === "active" || item.status === "cancelled") && (
        <p className="type-label text-muted-foreground">
          {item.status === "cancelled" && !item.unexpected ? m.sub_no_new() : m.sub_cancel_note()}
        </p>
      )}
      {item.history.length > 0 && (
        <div>
          <h3 className="type-title">{m.sub_history()}</h3>
          {priceHistory(item)
            .slice(0, limit)
            .map(({ transaction: t, price, changed }) => (
              <Row
                density="compact"
                key={t.id}
                render={<Link to="/transactions" search={{ open: t.id }} />}
              >
                <RowContent>
                  <RowTitle>{formatDate(t.date, getLocale())}</RowTitle>
                  {changed && <RowDescription>{m.sub_price_change()}</RowDescription>}
                </RowContent>
                <RowTrailing>
                  <Amount value={price} currency={ledger.currencyOf(price.instrument)} />
                </RowTrailing>
              </Row>
            ))}
          {item.history.length > limit && (
            <Button variant="ghost" onClick={() => setLimit(limit + 12)}>
              {m.plan_link_more()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
