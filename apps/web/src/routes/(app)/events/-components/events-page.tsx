import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { IoAdd, IoChevronDown, IoChevronForward } from "react-icons/io5";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { StatRows, StatRow, StatRowLabel, StatRowValue } from "#/components/stat.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardHeader,
  CardTitle,
  CardAction,
  CardContent,
  CardDescription,
} from "#/components/ui/card.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { lifeEvents } from "@aqmoney/core/lib/device-preferences.ts";
import type { LifeEvent } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { noteOf, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import { LabPage } from "../../-components/lab-page.tsx";
import type { LabData } from "../../-components/lab-page.tsx";
import { PurchasePicker } from "../../-components/purchase-picker.tsx";
import {
  eventExpense,
  eventSummary,
  inEvent,
  onEventDays,
  suggestedEvents,
} from "../-lib/events.ts";
import type { SuggestedEvent } from "../-lib/events.ts";
import { EventForm } from "./event-form.tsx";

const route = getRouteApi("/(app)/events/");

export function EventsPage() {
  return <LabPage title={m.nav_events()} content={Events} />;
}

function Events({ transactions, ledger, base, today }: LabData) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const events = useSelector(lifeEvents.atom);
  const [dialog, setDialog] = useState<"new" | "edit" | "pick">();
  const active = events.find((e) => e.id === open);
  const first = useMemo(() => {
    const has = events.map(inEvent);
    // the suggestions look a year back
    return transactions.reduce(
      (min, t) => (t.date < min && has.some((inOne) => inOne(t)) ? t.date : min),
      shiftDate(today, -365),
    );
  }, [transactions, events, today]);
  const { table } = useRateTable({ ledger, base, today, first, last: today });
  const summaries = useMemo(
    () => events.map((e) => eventSummary(e, transactions, ledger, table, today)),
    [events, transactions, ledger, table, today],
  );
  const suggested = useMemo(
    () =>
      suggestedEvents(
        events,
        transactions,
        { ...ledger, monthStartDay: ledger.user.monthStartDay, rates: table },
        today,
      ).map((suggestion) => {
        const event = eventOf(suggestion);
        return { event, summary: eventSummary(event, transactions, ledger, table, today) };
      }),
    [events, transactions, ledger, table, today],
  );
  const save = (event: LifeEvent) => {
    const exists = events.some((e) => e.id === event.id);
    lifeEvents.set(
      exists ? events.map((e) => (e.id === event.id ? event : e)) : [event, ...events],
    );
    setDialog(undefined);
    if (!exists) {
      void navigate({ search: (prev) => ({ ...prev, open: event.id }) });
    }
  };
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{m.event_list()}</CardTitle>
          <CardAction>
            <Button size="sm" onClick={() => setDialog("new")}>
              <IoAdd />
              {m.projection_plan_new()}
            </Button>
          </CardAction>
          <CardDescription>{m.event_about()}</CardDescription>
        </CardHeader>
        <CardContent className={summaries.length === 0 ? "hidden" : undefined}>
          <div className="list-bleed">
            {summaries.map((summary) => {
              const { event, rows } = summary;
              const expanded = event.id === open;
              const Chevron = expanded ? IoChevronDown : IoChevronForward;
              return (
                <div key={event.id}>
                  <Row
                    selected={expanded}
                    render={
                      <Link
                        to="/events"
                        aria-expanded={expanded}
                        search={(prev) => ({ ...prev, open: expanded ? undefined : event.id })}
                      />
                    }
                  >
                    <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <RowContent>
                      <RowTitle>{event.name}</RowTitle>
                      <RowDescription>
                        {[
                          ...(event.days ? [daysText(event.days)] : []),
                          m.event_count({ count: rows.length }),
                          ...event.participants,
                        ].join(" · ")}
                      </RowDescription>
                    </RowContent>
                    <RowTrailing>
                      <ValuedAmount value={summary.total} rates={summary.rates} currency={base} />
                    </RowTrailing>
                  </Row>
                  {expanded && (
                    <EventDetails
                      summary={summary}
                      ledger={ledger}
                      onEdit={() => setDialog("edit")}
                      onPick={() => setDialog("pick")}
                      onRemove={() => {
                        lifeEvents.set(events.filter((e) => e.id !== event.id));
                        void navigate({ search: (prev) => ({ ...prev, open: undefined }) });
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
        {events.length > 0 && (
          <div>
            <Button
              size="sm"
              variant="secondary"
              role="link"
              nativeButton={false}
              render={<Link to="/analytics" search={{ withoutEvents: true }} />}
            >
              {m.event_analytics()}
            </Button>
          </div>
        )}
        <p className="type-label text-muted-foreground">{m.lab_local()}</p>
      </Card>
      {suggested.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{m.event_suggested()}</CardTitle>
            <CardDescription>{m.event_suggested_about()}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="list-bleed">
              {suggested.map(({ event, summary }) => (
                <div key={event.transactions[0]} className="flex items-center gap-2 pr-3">
                  <Row className="min-w-0 flex-1">
                    <RowContent>
                      <RowTitle>{event.name}</RowTitle>
                      <RowDescription>
                        {[
                          daysText({
                            from: summary.rows.at(-1)?.date ?? today,
                            to: summary.rows[0]?.date ?? today,
                          }),
                          m.event_count({ count: summary.rows.length }),
                        ].join(" · ")}
                      </RowDescription>
                    </RowContent>
                    <RowTrailing>
                      <ValuedAmount value={summary.total} rates={summary.rates} currency={base} />
                    </RowTrailing>
                  </Row>
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`${m.sub_add()}: ${event.name}`}
                    onClick={() => save({ ...event, id: crypto.randomUUID() })}
                  >
                    {m.sub_add()}
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      {(dialog === "new" || (dialog === "edit" && active)) && (
        <EventForm
          event={dialog === "new" ? undefined : active}
          ledger={ledger}
          onSave={save}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === "pick" && active && (
        <PurchasePicker
          ledger={ledger}
          title={active.name}
          transactions={transactions.filter((t) => eventExpense(t, ledger))}
          initial={transactions
            .filter((t) => eventExpense(t, ledger) && inEvent(active)(t))
            .map((t) => t.id)}
          onSave={(ids) => {
            const picked = new Set(ids);
            const onDays = transactions.filter((t) => onEventDays(active, t)).map((t) => t.id);
            const own = new Set(onDays);
            save({
              ...active,
              transactions: ids.filter((id) => !own.has(id)),
              excluded: onDays.filter((id) => !picked.has(id)),
            });
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  );
}

/** The id is given once it is kept. */
const eventOf = ({ name, transactions }: SuggestedEvent): LifeEvent => ({
  id: "",
  name,
  participants: [],
  budget: null,
  transactions: transactions.map((t) => t.id),
});

const daysText = ({ from, to }: { from: string; to: string }) =>
  from === to
    ? formatDate(to, getLocale())
    : `${formatShortDate(from, getLocale())} – ${formatDate(to, getLocale())}`;

function EventDetails({
  ledger,
  summary,
  onEdit,
  onPick,
  onRemove,
}: {
  ledger: Ledger;
  summary: ReturnType<typeof eventSummary>;
  onEdit: () => void;
  onPick: () => void;
  onRemove: () => void;
}) {
  const { event, budget, remaining, categories, rows, rates } = summary;
  const currency = ledger.currencyOf(ledger.currency);
  const [limit, setLimit] = useState(20);
  return (
    <div className="flex flex-col gap-5 px-3 py-5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onPick}>
          {m.event_select()}
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          {m.savings_set_edit()}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger render={<Button size="sm" variant="quiet" />}>
            {m.editor_delete()}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.confirm_delete_title({ name: event.name })}</AlertDialogTitle>
              <AlertDialogDescription>{m.event_remove()}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onRemove}>
                {m.editor_delete()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {event.participants.length > 0 && (
        <p className="type-body wrap-anywhere">{event.participants.join(", ")}</p>
      )}
      {budget && remaining && (
        <StatRows>
          <StatRow>
            <StatRowLabel>{m.nav_budget()}</StatRowLabel>
            <StatRowValue>
              <ValuedAmount value={budget.money} rates={noteOf([budget])} currency={currency} />
            </StatRowValue>
          </StatRow>
          <StatRow>
            <StatRowLabel>{m.plan_budget_left()}</StatRowLabel>
            <StatRowValue>
              <ValuedAmount
                value={remaining}
                rates={noteOf([budget, rates])}
                tone={remaining.units < 0 ? "negative" : "plain"}
                currency={currency}
              />
            </StatRowValue>
          </StatRow>
        </StatRows>
      )}
      {rows.length > 0 && (
        <>
          <div className="flex flex-col gap-3">
            <h3 className="type-title">
              {m.analytics_by_category_title({ kind: m.overview_expenses() })}
            </h3>
            <StatRows>
              {categories.map((group) => (
                <StatRow key={group.id}>
                  <StatRowLabel>
                    {ledger.tagsById.get(group.id)?.title ?? m.tx_no_category()}
                  </StatRowLabel>
                  <StatRowValue>
                    <ValuedAmount value={group.value} rates={group.rates} currency={currency} />
                  </StatRowValue>
                </StatRow>
              ))}
            </StatRows>
          </div>
          <div>
            <h3 className="type-title">{m.nav_transactions()}</h3>
            {rows.slice(0, limit).map((t) => (
              <div key={t.id} className="flex items-center">
                <time dateTime={t.date} className="w-16 shrink-0 type-label text-muted-foreground">
                  {formatShortDate(t.date, getLocale())}
                </time>
                <TransactionRow
                  className="flex-1"
                  transaction={t}
                  ledger={ledger}
                  render={<Link to="/transactions" search={{ open: t.id }} />}
                />
              </div>
            ))}
            {rows.length > limit && (
              <Button variant="ghost" onClick={() => setLimit(limit + 20)}>
                {m.plan_link_more()}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
