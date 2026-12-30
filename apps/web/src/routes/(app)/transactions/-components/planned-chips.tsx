import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { IoAlertCircle, IoCalendar } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { agendaOf } from "@aqmoney/core/schedule/agenda.ts";

/** Over a phone's whole list: the planned operations missed and to come, which are on Schedule. */
export function PlannedChips({ ledger }: { ledger: Ledger }) {
  const markers = useReminderMarkers().data;
  const today = useToday();
  const agenda = useMemo(
    () =>
      markers &&
      agendaOf(markers, {
        today,
        context: {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
        matches: () => true,
      }),
    [markers, today, ledger],
  );
  const missed = agenda?.missed.length ?? 0;
  const upcoming = agenda?.days.reduce((n, day) => n + day.transactions.length, 0) ?? 0;
  return (
    <div className="flex flex-wrap gap-2 pt-4 empty:hidden">
      {missed > 0 && (
        <Button variant="secondary" nativeButton={false} render={<Link to="/schedule" />}>
          <IoAlertCircle data-icon="inline-start" className="text-caution" />
          {`${m.plan_missed_title()} · ${missed}`}
        </Button>
      )}
      {upcoming > 0 && (
        <Button variant="secondary" nativeButton={false} render={<Link to="/schedule" />}>
          <IoCalendar data-icon="inline-start" />
          {`${m.overview_coming_up()} · ${upcoming}`}
        </Button>
      )}
    </div>
  );
}
