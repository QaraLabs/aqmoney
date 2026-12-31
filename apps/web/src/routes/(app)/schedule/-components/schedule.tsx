import { IoAdd, IoCalendar, IoSearch } from "react-icons/io5";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";

import { Gone } from "#/components/gone.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Pane } from "#/components/page.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import type { Filters } from "#/features/filters/index.ts";
import { TransactionEditor, TransactionEditorSheet } from "#/features/transaction-editor/index.ts";
import { DayHeader, GroupHeader, useDayList } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { money } from "@aqmoney/core/lib/money.ts";
import { recordingOf, repeatOf } from "@aqmoney/core/lib/schedule.ts";
import { useReminders } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { agendaTarget, dayNote, MISSED_SHOWN } from "@aqmoney/core/schedule/agenda.ts";
import type { Agenda } from "@aqmoney/core/schedule/agenda.ts";
import { LinkPlanDialog } from "./link-plan-dialog.tsx";
import { OccurrenceEditor, PlanEditor } from "./plan-editor.tsx";
import { PlannedRow } from "./planned-row.tsx";
import { ScheduleCalendar } from "./schedule-calendar.tsx";

// The Schedule (DESIGN.md, Schedule): every planned operation in one agenda, the missed ones on top and
// then the days to come, beside a calendar that moves through it. Recording an occurrence and
// editing its series open where a transaction's editor does, over the calendar's place on a wide
// screen, so the agenda stays as it was and is there again when they close.

const route = getRouteApi("/(app)/schedule/");

const ROW_HEIGHT = 60;

export function Schedule({
  agenda,
  ledger,
  filters,
  onDayChange,
}: {
  agenda: Agenda;
  ledger: Ledger;
  filters: Filters;
  onDayChange: (day: string | undefined) => void;
}) {
  const routeSearch = route.useSearch();
  const { day, plan, occurrence, record } = routeSearch;
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  const [linking, setLinking] = useState<ReminderMarker>();
  const close = () =>
    void navigate({
      search: (prev) => ({
        ...prev,
        plan: undefined,
        copy: undefined,
        yearly: undefined,
        occurrence: undefined,
        record: undefined,
      }),
    });

  return (
    <div className="flex min-h-0 flex-1 gap-12">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {agenda.markers.size === 0 ? (
          <NothingPlanned filters={filters} />
        ) : (
          <AgendaList agenda={agenda} ledger={ledger} onLink={setLinking} />
        )}
      </div>
      {plan ? (
        <PlanEditor
          key={plan}
          ledger={ledger}
          id={plan}
          copy={routeSearch.copy}
          yearly={routeSearch.yearly}
          firstDay={day}
          onClose={close}
        />
      ) : occurrence ? (
        <OccurrenceEditor
          key={occurrence}
          ledger={ledger}
          marker={agenda.markers.get(occurrence)}
          onClose={close}
        />
      ) : record ? (
        <RecordPane
          key={record}
          ledger={ledger}
          marker={agenda.markers.get(record)}
          onClose={close}
        />
      ) : (
        wide && (
          <Card className="w-70 shrink-0 self-start">
            <CardContent>
              <ScheduleCalendar
                agenda={agenda}
                ledger={ledger}
                day={day}
                onDayChange={onDayChange}
                className="p-0"
              />
            </CardContent>
          </Card>
        )
      )}
      {linking && (
        <LinkPlanDialog marker={linking} ledger={ledger} onClose={() => setLinking(undefined)} />
      )}
    </div>
  );
}

function AgendaList({
  agenda,
  ledger,
  onLink,
}: {
  agenda: Agenda;
  ledger: Ledger;
  onLink: (marker: ReminderMarker) => void;
}) {
  const { day, plan, occurrence, record } = route.useSearch();
  const reminders = useReminders().data;
  const remindersById = useMemo(
    () => new Map((reminders ?? []).map((r) => [r.id, r])),
    [reminders],
  );
  const locale = useSelector(localeAtom);
  const today = useToday();
  const main = ledger.currencyOf(ledger.currency);
  const scrollRef = useRef<HTMLDivElement>(null);
  const target = day === undefined ? undefined : agendaTarget(agenda, day);

  const [showAll, setShowAll] = useState(false);
  // a picked day's missed operation shows whatever is folded
  const folded = !showAll && !agenda.missed.slice(MISSED_SHOWN).some((t) => t.id === target);
  const groups = useMemo((): Array<DayGroup> => {
    const missed = folded ? agenda.missed.slice(0, MISSED_SHOWN) : agenda.missed;
    const none = { money: money(0, ledger.currency), rateDate: null };
    return missed[0]
      ? [
          { date: missed[0].date, transactions: missed, expenses: none, income: none },
          ...agenda.days,
        ]
      : [...agenda.days];
  }, [agenda, folded, ledger.currency]);

  // Back and Forward bring the agenda back to the row it showed, as the Transactions list does
  const restored = useElementScrollRestoration({ id: "agenda" });
  const { items, current, setCursor, virtualizer } = useDayList({
    groups,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    preferred: record ?? occurrence,
    initialOffset: restored?.scrollY,
    overscan: 10,
  });

  // A day scrolls into view once, when it is picked: a save that changes the rows under it, or
  // coming back to this entry, leaves the agenda where the reader had it.
  const scrolledTo = useRef(restored ? day : undefined);
  useEffect(() => {
    if (scrolledTo.current === day) {
      return;
    }
    const index = items.findIndex((item) => item.key === target);
    if (target !== undefined && index < 0) {
      return;
    }
    scrolledTo.current = day;
    if (index >= 0) {
      virtualizer.scrollToIndex(index, { align: "start" });
    }
  }, [day, target, items, virtualizer]);

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="agenda"
      className="page-bleed -mr-3 min-h-0 flex-1 overflow-y-auto pr-0 pb-16 max-sm:pb-4"
      role="list"
      aria-label={m.nav_schedule()}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtual) => {
          const item = items[virtual.index];
          if (!item) {
            return null;
          }
          const marker = item.kind === "row" ? agenda.markers.get(item.key) : undefined;
          const missed = (item.kind === "day" ? item.group.date : item.transaction.date) < today;
          // the picked day stands out whole: its heading and its rows on one fill
          const date = item.kind === "day" ? item.group.date : item.transaction.date;
          const picked = date === day && !(missed && item.kind === "day");
          return (
            <div
              key={virtual.key}
              data-index={virtual.index}
              ref={virtualizer.measureElement}
              className={cn("absolute top-0 left-0 w-full", picked && "rounded-xl bg-selected")}
              style={{ transform: `translateY(${virtual.start}px)` }}
              role="listitem"
              aria-current={picked && item.kind === "day" ? "date" : undefined}
            >
              {item.kind === "row" ? (
                marker &&
                (() => {
                  const reminder = remindersById.get(marker.reminder);
                  return (
                    <PlannedRow
                      marker={marker}
                      transaction={item.transaction}
                      ledger={ledger}
                      missed={missed}
                      series={reminder !== undefined && repeatOf(reminder) !== "once"}
                      selected={
                        record === marker.id || occurrence === marker.id || plan === marker.reminder
                      }
                      current={current === item.key}
                      onFocus={() => setCursor(item.key)}
                      onLink={onLink}
                    />
                  );
                })()
              ) : missed ? (
                <GroupHeader
                  first={virtual.index === 0}
                  title={
                    <>
                      <span className="text-caution">{m.plan_missed_title()}</span>
                      {` · ${agenda.missed.length}`}
                    </>
                  }
                >
                  {agenda.missed.length > MISSED_SHOWN && (
                    <Button
                      variant="quiet"
                      size="xs"
                      aria-expanded={!folded}
                      onClick={() => setShowAll(folded)}
                    >
                      {folded ? m.plan_missed_all() : m.plan_missed_fewer()}
                    </Button>
                  )}
                </GroupHeader>
              ) : (
                <DayHeader
                  first={virtual.index === 0}
                  group={item.group}
                  currency={main}
                  note={dayNote(date, today, locale)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NothingPlanned({ filters }: { filters: Filters }) {
  const filtered = filters.count > 0;
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">{filtered ? <IoSearch /> : <IoCalendar />}</EmptyMedia>
        <EmptyTitle>{filtered ? m.plan_filtered_empty_title() : m.plan_empty_title()}</EmptyTitle>
        {!filtered && <EmptyDescription>{m.plan_empty_description()}</EmptyDescription>}
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          <Button variant="secondary" onClick={filters.clear}>
            {m.tx_filters_reset()}
          </Button>
        ) : (
          <Button
            variant="secondary"
            render={
              <Link
                from="/schedule/"
                to="/schedule"
                search={(prev) => ({
                  ...prev,
                  plan: "new",
                  occurrence: undefined,
                  record: undefined,
                })}
              />
            }
            nativeButton={false}
          >
            <IoAdd data-icon="inline-start" />
            {m.plan_new_title()}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}

// One occurrence being saved as a transaction: the transaction editor on the plan's values.
function RecordPane({
  ledger,
  marker,
  onClose,
}: {
  ledger: Ledger;
  /** None once it is recorded or skipped, here or on another device, so it is not recorded twice. */
  marker: ReminderMarker | undefined;
  onClose: () => void;
}) {
  const wide = useMediaQuery("(min-width: 1280px)");
  const today = useToday();
  if (marker === undefined) {
    return <Gone onClose={onClose} />;
  }
  const editor = (
    <TransactionEditor
      ledger={ledger}
      open="new"
      plan={{ marker, transaction: recordingOf(marker, today) }}
      focusAmount={!wide}
      onClose={onClose}
    />
  );
  if (wide) {
    return <Pane>{editor}</Pane>;
  }
  return (
    <TransactionEditorSheet fullScreen onClose={onClose}>
      {editor}
    </TransactionEditorSheet>
  );
}
