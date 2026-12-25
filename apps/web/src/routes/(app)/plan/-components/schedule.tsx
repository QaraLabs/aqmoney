import { CalendarCheckIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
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
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import { relativeFormat } from "#/lib/intl.ts";
import { localeAtom } from "#/lib/locale.ts";
import { isoDate } from "#/lib/month.ts";
import { money } from "#/lib/money.ts";
import { dayNumber } from "#/lib/rates.ts";
import { recordingOf, repeatOf } from "#/lib/schedule.ts";
import { useReminders, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { agendaTarget, MISSED_SHOWN, type Agenda } from "../-lib/agenda.ts";
import { LinkPlanDialog } from "./link-plan-dialog.tsx";
import { OccurrenceEditor, PlanEditor } from "./plan-editor.tsx";
import { PlannedRow } from "./planned-row.tsx";
import { ScheduleCalendar } from "./schedule-calendar.tsx";

// The Schedule (DESIGN.md, Plans): every planned operation in one agenda, the missed ones on top and
// then the days to come, beside a calendar that moves through it. Recording an occurrence and
// editing its series open where a transaction's editor does, over the calendar's place on a wide
// screen, so the agenda stays as it was and is there again when they close.

const route = getRouteApi("/(app)/plan/");

const ROW_HEIGHT = 56;
/** A day further off than this is read by its date alone. */
const SOON_DAYS = 13;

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
  const { day, plan, occurrence, record } = route.useSearch();
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  const [linking, setLinking] = useState<ReminderMarker>();
  const close = () =>
    void navigate({
      search: (prev) => ({ ...prev, plan: undefined, occurrence: undefined, record: undefined }),
    });

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <Card className="min-h-0 min-w-0 flex-1 gap-0 py-0">
        {agenda.markers.size === 0 ? (
          <NothingPlanned filters={filters} />
        ) : (
          <AgendaList agenda={agenda} ledger={ledger} onLink={setLinking} />
        )}
      </Card>
      {plan ? (
        <PlanEditor key={plan} ledger={ledger} id={plan} onClose={close} />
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
          <Card className="w-85 shrink-0 gap-0 self-start py-1">
            <CardContent className="px-0">
              <ScheduleCalendar
                agenda={agenda}
                ledger={ledger}
                day={day}
                onDayChange={onDayChange}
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
  const today = isoDate(new Date());
  const main = ledger.currencyOf(ledger.currency);
  const scrollRef = useRef<HTMLDivElement>(null);
  const target = day === undefined ? undefined : agendaTarget(agenda, day);

  const [showAll, setShowAll] = useState(false);
  // a picked day's missed operation shows whatever is folded
  const folded = !showAll && !agenda.missed.slice(MISSED_SHOWN).some((t) => t.id === target);
  const groups = useMemo((): DayGroup[] => {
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
    if (scrolledTo.current === day) return;
    const index = items.findIndex((item) => item.key === target);
    if (target !== undefined && index < 0) return;
    scrolledTo.current = day;
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "start" });
  }, [day, target, items, virtualizer]);

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="agenda"
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable] max-sm:pb-[calc(--spacing(3)+var(--fab-clearance,0px))]"
      role="list"
      aria-label={m.plan_schedule()}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtual) => {
          const item = items[virtual.index];
          if (!item) return null;
          const marker = item.kind === "row" ? agenda.markers.get(item.key) : undefined;
          const missed = (item.kind === "day" ? item.group.date : item.transaction.date) < today;
          // the picked day stands out whole: its heading and its rows on one fill
          const date = item.kind === "day" ? item.group.date : item.transaction.date;
          const picked = date === day && !(missed && item.kind === "day");
          const away = dayNumber(date) - dayNumber(today);
          return (
            <div
              key={virtual.key}
              data-index={virtual.index}
              ref={virtualizer.measureElement}
              className={cn(
                "absolute top-0 left-0 w-full",
                picked && "bg-selected",
                picked && (missed || item.kind === "day") && "rounded-t-xl",
                picked && (missed || items[virtual.index + 1]?.kind !== "row") && "rounded-b-xl",
              )}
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
                  group={item.group}
                  currency={main}
                  note={
                    away > 0 && away <= SOON_DAYS
                      ? relativeFormat(locale).format(away, "day")
                      : undefined
                  }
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
        <EmptyMedia variant="icon">
          {filtered ? <MagnifyingGlassIcon /> : <CalendarCheckIcon />}
        </EmptyMedia>
        <EmptyTitle>{filtered ? m.plan_filtered_empty_title() : m.plan_empty_title()}</EmptyTitle>
        <EmptyDescription>
          {filtered ? m.tx_empty_filters_description() : m.plan_empty_description()}
        </EmptyDescription>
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
                from="/plan/"
                to="/plan"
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
            <PlusIcon data-icon="inline-start" />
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
  const gone = marker === undefined;
  useEffect(() => {
    if (gone) onClose();
    // once, when it is found gone; the close handler is a new function on every render
  }, [gone]);
  if (gone) return null;
  const editor = (
    <TransactionEditor
      ledger={ledger}
      open="new"
      plan={{ marker, transaction: recordingOf(marker, isoDate(new Date())) }}
      focusAmount={!wide}
      onClose={onClose}
    />
  );
  if (wide) return <Card className="w-pane shrink-0 gap-0 py-0">{editor}</Card>;
  return (
    <TransactionEditorSheet fullScreen onClose={onClose}>
      {editor}
    </TransactionEditorSheet>
  );
}
