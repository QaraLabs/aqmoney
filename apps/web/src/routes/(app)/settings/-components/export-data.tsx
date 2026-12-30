import { IoDownload } from "react-icons/io5";
import { getRouteApi } from "@tanstack/react-router";
import { useMemo } from "react";

import { PeriodPicker } from "#/components/period-picker.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { downloadFile } from "#/lib/download.ts";
import {
  accountsCsv,
  backupJson,
  categoriesCsv,
  payeesCsv,
} from "@aqmoney/core/lib/export-files.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import {
  PERIOD_PRESETS,
  periodFromSearch,
  periodToSearch,
  rangeDays,
  resolvePeriod,
} from "@aqmoney/core/lib/period.ts";
import type { Period } from "@aqmoney/core/lib/period.ts";
import { transactionsCsv } from "@aqmoney/core/lib/transactions-csv.ts";
import { useCollections } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const route = getRouteApi("/(app)/settings/");
const DEFAULT_PERIOD = "all";

// Settings, Export: the transactions of a period, all by default, as a CSV file made in the
// browser (`lib/transactions-csv.ts`), the other lists as CSV, and the whole replica as a JSON
// backup (`lib/export-files.ts`). The period is in the URL.
export function ExportData() {
  const state = useLedger();
  if (state.status !== "ready") {
    return null;
  }
  return <ExportCard ledger={state.ledger} />;
}

const csv = (name: string, text: string) =>
  downloadFile(`aqmoney-${name}.csv`, text, "text/csv;charset=utf-8");

function ExportCard({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const transactions = useTransactions().data;
  const collections = useCollections();
  const today = useToday();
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
    downloadFile(
      `aqmoney-transactions-${from}-${to}.csv`,
      transactionsCsv(rows, ledger),
      "text/csv;charset=utf-8",
    );
  };
  const backup = () => {
    if (!collections) {
      return;
    }
    downloadFile(
      `aqmoney-backup-${today}.json`,
      backupJson((name) => collections[name].toArray, new Date()),
      "application/json",
    );
  };

  return (
    <Card>
      <CardContent>
        <FieldGroup className="gap-5">
          <Field orientation="responsive" className="justify-between">
            <FieldTitle>{m.settings_export_transactions()}</FieldTitle>
            <div className="flex flex-wrap items-center gap-2">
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
              <DownloadButton
                file={m.settings_export_transactions()}
                className="max-sm:w-full"
                disabled={rows.length === 0}
                onClick={download}
              />
            </div>
          </Field>
          {[
            {
              title: m.settings_export_accounts(),
              save: () => csv("accounts", accountsCsv(ledger)),
            },
            {
              title: m.settings_export_categories(),
              save: () => csv("categories", categoriesCsv(ledger)),
            },
            { title: m.settings_export_payees(), save: () => csv("payees", payeesCsv(ledger)) },
          ].map(({ title, save }) => (
            <Field key={title} orientation="horizontal" className="justify-between">
              <FieldTitle>{title}</FieldTitle>
              <DownloadButton file={title} onClick={save} />
            </Field>
          ))}
          <Field orientation="horizontal" className="justify-between">
            <FieldContent>
              <FieldTitle>{m.settings_export_backup()}</FieldTitle>
              <FieldDescription>{m.settings_export_backup_hint()}</FieldDescription>
            </FieldContent>
            <DownloadButton
              file={m.settings_export_backup()}
              disabled={!collections}
              onClick={backup}
            />
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

function DownloadButton({
  file,
  ...props
}: Pick<React.ComponentProps<typeof Button>, "className" | "disabled" | "onClick"> & {
  /** What it saves, for a screen reader. */
  file: string;
}) {
  return (
    <Button variant="secondary" aria-label={`${m.settings_export_download()}: ${file}`} {...props}>
      <IoDownload data-icon="inline-start" />
      {m.settings_export_download()}
    </Button>
  );
}
