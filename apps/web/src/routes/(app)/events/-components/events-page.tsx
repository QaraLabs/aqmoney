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
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { noteOf } from "@aqmoney/core/lib/rates.ts";
import { useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import { LabPage } from "../../-components/lab-page.tsx";
import type { LabData } from "../../-components/lab-page.tsx";
import { PurchasePicker } from "../../-components/purchase-picker.tsx";
import { eventExpense, eventSummary } from "../-lib/events.ts";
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
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const first = useMemo(
    () =>
      events.reduce(
        (min, e) =>
          e.transactions.reduce((day, id) => {
            const date = byId.get(id)?.date;
            return date && date < day ? date : day;
          }, min),
        today,
      ),
    [byId, events, today],
  );
  const { table } = useRateTable({ ledger, base, today, first, last: today });
  const summaries = useMemo(
    () => events.map((e) => eventSummary(e, byId, ledger, table, today)),
    [events, byId, ledger, table, today],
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
        <CardContent className="list-bleed">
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
                      {[m.event_count({ count: rows.length }), ...event.participants].join(" · ")}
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
          initial={active.transactions.filter((id) => {
            const t = byId.get(id);
            return t && eventExpense(t, ledger);
          })}
          onSave={(ids) => save({ ...active, transactions: ids })}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  );
}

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
