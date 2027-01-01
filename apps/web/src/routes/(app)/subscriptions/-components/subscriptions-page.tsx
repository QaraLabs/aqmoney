import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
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
import { chargedFor } from "@aqmoney/core/insights/insights.ts";
import { payeeOf } from "@aqmoney/core/lib/breakdown.ts";
import { subscriptionChoices } from "@aqmoney/core/lib/device-preferences.ts";
import type { SubscriptionChoice } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { flowOf } from "@aqmoney/core/lib/ledger.ts";
import { useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import { useReminderMarkers, useReminders } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import { LabPage } from "../../-components/lab-page.tsx";
import type { LabData } from "../../-components/lab-page.tsx";
import { PurchasePicker } from "../../-components/purchase-picker.tsx";
import { anniversary, subscriptions } from "../-lib/subscriptions.ts";
import type { Subscription } from "../-lib/subscriptions.ts";

const route = getRouteApi("/(app)/subscriptions/");

export function SubscriptionsPage() {
  return <LabPage title={m.nav_subscriptions()} content={Subscriptions} />;
}

function Subscriptions({ transactions, ledger, base, today }: LabData) {
  const choices = useSelector(subscriptionChoices.atom);
  const markers = useReminderMarkers({ from: today }).data;
  const plans = useReminders().data;
  const { table } = useRateTable({
    ledger,
    base,
    today,
    first: anniversary(today, -12),
    last: today,
  });
  const [adding, setAdding] = useState(false);
  const { open } = route.useSearch();
  const data = useMemo(
    () =>
      markers &&
      plans &&
      subscriptions(
        transactions,
        { ...ledger, monthStartDay: ledger.user.monthStartDay, rates: table },
        today,
        choices,
        markers,
        plans,
      ),
    [transactions, ledger, table, today, choices, markers, plans],
  );
  if (!data) {
    return <RowsSkeleton count={5} />;
  }
  const groups = [
    { title: m.sub_upcoming(), items: data.active },
    { title: m.sub_suggested(), items: data.items.filter((i) => i.status === "suggested") },
    { title: m.sub_cancelled(), items: data.items.filter((i) => i.status === "cancelled") },
    { title: m.sub_ignored(), items: data.items.filter((i) => i.status === "ignored") },
  ];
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
          {data.items.some((i) => i.status === "active" || i.status === "cancelled") && (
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
                <StatValue>{data.active.filter((i) => !i.marker).length}</StatValue>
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
      {groups.map(
        (group) =>
          group.items.length > 0 && (
            <Card key={group.title}>
              <CardHeader>
                <CardTitle>{group.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="list-bleed">
                  {group.items.map((item) => {
                    const expanded = open === item.id || item.history.some((t) => t.id === open);
                    const Chevron = expanded ? IoChevronDown : IoChevronForward;
                    const date = formatDate(item.nextDate, getLocale());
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
                            <RowDescription>
                              {item.status === "active" || item.status === "suggested"
                                ? [
                                    item.yearly ? m.plan_repeat_year() : m.plan_repeat_month(),
                                    item.marker
                                      ? m.sub_scheduled({ date })
                                      : m.sub_predicted({ date }),
                                  ].join(" · ")
                                : item.status === "cancelled" && item.choice
                                  ? m.sub_since({ date: formatDate(item.choice.date, getLocale()) })
                                  : m.sub_ignored()}
                            </RowDescription>
                          </RowContent>
                          <RowTrailing>
                            <Amount
                              value={item.price}
                              currency={ledger.currencyOf(item.price.instrument)}
                            />
                            {item.unexpected && (
                              <span className="type-label text-caution">
                                {m.sub_charged_again()}
                              </span>
                            )}
                            {(item.status === "active" || item.status === "suggested") &&
                              !item.marker && (
                                <span className="type-label text-muted-foreground">
                                  {m.sub_missing()}
                                </span>
                              )}
                          </RowTrailing>
                        </Row>
                        {expanded && (
                          <SubscriptionDetails item={item} ledger={ledger} today={today} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ),
      )}
      <p className="type-label text-muted-foreground max-sm:py-4">{m.lab_local()}</p>
      {adding && (
        <PurchasePicker
          title={m.sub_pick()}
          ledger={ledger}
          transactions={transactions.filter((t) => {
            const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
            return (
              t.date <= today &&
              flow?.side === "expense" &&
              !flow.refund &&
              payeeOf(t, ledger.merchantsById)
            );
          })}
          onClose={() => setAdding(false)}
          onSave={(ids) => {
            const selected = new Set(ids);
            const byName = new Map(choices.map((c) => [c.payee.toLocaleLowerCase(), c]));
            for (const t of transactions) {
              if (!selected.has(t.id)) {
                continue;
              }
              const payee = payeeOf(t, ledger.merchantsById);
              if (payee) {
                byName.set(payee.toLocaleLowerCase(), {
                  payee,
                  date: today,
                  status: "active",
                  known: [],
                });
              }
            }
            subscriptionChoices.set([...byName.values()]);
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
  const change = (status: SubscriptionChoice["status"]) => {
    const rest = subscriptionChoices.atom
      .get()
      .filter((c) => c.payee.toLocaleLowerCase() !== item.key);
    const known = item.history.filter((t) => t.date === today).map((t) => t.id);
    subscriptionChoices.set([...rest, { payee: item.payee, status, date: today, known }]);
  };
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
          {item.history.slice(0, limit).map((t, i) => {
            const price = chargedFor(t);
            const previous = item.history[i + 1];
            const before = previous && chargedFor(previous);
            const changed =
              before && before.instrument === price.instrument && before.units !== price.units;
            return (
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
            );
          })}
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
