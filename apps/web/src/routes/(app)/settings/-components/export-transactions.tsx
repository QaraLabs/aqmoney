import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { getRouteApi } from "@tanstack/react-router";
import { useMemo } from "react";

import { PeriodPicker } from "#/components/period-picker.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { isoDate } from "#/lib/month.ts";
import {
  PERIOD_PRESETS,
  periodFromSearch,
  periodToSearch,
  rangeDays,
  resolvePeriod,
  type Period,
} from "#/lib/period.ts";
import { transactionsCsv } from "#/lib/transactions-csv.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

const route = getRouteApi("/(app)/settings/");
const DEFAULT_PERIOD = "all";

// Settings, Export: the transactions of a period, all by default, as a CSV file made in the
// browser (`lib/transactions-csv.ts`). The period is in the URL like on Savings and Trends.
export function ExportTransactions() {
  const state = useLedger();
  if (state.status !== "ready") return null;
  return <ExportCard ledger={state.ledger} />;
}

function ExportCard({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const transactions = useTransactions().data;
  const today = isoDate(new Date());
  const period = periodFromSearch(search, {
    presets: PERIOD_PRESETS,
    fallback: DEFAULT_PERIOD,
    today,
  });
  // Where "All time" and the calendar start. Opening amounts have no date (`isUndated`), so they
  // are no day to start from; all time still exports them, with every other row up to today.
  const first = useMemo(() => firstDatedDay(transactions ?? []), [transactions]);
  const resolve = (of: Period) => resolvePeriod(of, { today, first });
  const range = resolve(period);
  const rows =
    transactions?.filter((t) => (period === "all" || t.date >= range.from) && t.date < range.to) ??
    [];

  const download = () => {
    const { first: from, last: to } = rangeDays(range);
    const url = URL.createObjectURL(
      new Blob([transactionsCsv(rows, ledger)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `aqmoney-transactions-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_export()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        <PeriodPicker
          className="max-sm:w-full"
          period={period}
          resolve={resolve}
          presets={PERIOD_PRESETS}
          first={first}
          today={today}
          onPeriodChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, ...periodToSearch(next, DEFAULT_PERIOD) }),
              replace: true,
            })
          }
        />
        <Button
          variant="secondary"
          className="max-sm:w-full"
          disabled={rows.length === 0}
          onClick={download}
        >
          <DownloadSimpleIcon data-icon="inline-start" />
          {m.settings_export_download()}
        </Button>
      </CardContent>
    </Card>
  );
}
