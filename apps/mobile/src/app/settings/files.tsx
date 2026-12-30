import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import {
  accountsCsv,
  backupJson,
  categoriesCsv,
  payeesCsv,
} from "@aqmoney/core/lib/export-files.ts";
import { transactionsCsv } from "@aqmoney/core/lib/transactions-csv.ts";
import {
  useBackend,
  useCollections,
  useRestoreBackup,
  useSession,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Icon } from "#/components/icon.tsx";
import { Group, GroupHeading } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SETTING_INSET, SettingRow } from "#/components/setting-row.tsx";
import { showToast } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { RestoreBackup } from "#/connect/restore-backup.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { exportFile } from "#/settings/export-file.ts";

export default function Files() {
  useLocale();
  const insets = useSafeAreaInsets();
  const demo = useSession() === "demo";
  return (
    <StackScreen title={m.settings_section_files()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        <WithLedger>{({ ledger }) => <Exports ledger={ledger} />}</WithLedger>
        {!demo && <Restore />}
      </ScrollView>
    </StackScreen>
  );
}

function Exports({ ledger }: { ledger: Ledger }) {
  const theme = useTheme();
  const today = useToday();
  const transactions = useTransactions().data;
  const collections = useCollections();
  const csv = (name: string, text: () => string) => () =>
    share(`aqmoney-${name}-${today}.csv`, text(), "text/csv");
  const files = [
    {
      label: m.settings_export_transactions(),
      save: () => {
        if (transactions) {
          csv("transactions", () => transactionsCsv(transactions, ledger))();
        }
      },
    },
    { label: m.settings_export_accounts(), save: csv("accounts", () => accountsCsv(ledger)) },
    { label: m.settings_export_categories(), save: csv("categories", () => categoriesCsv(ledger)) },
    { label: m.settings_export_payees(), save: csv("payees", () => payeesCsv(ledger)) },
    {
      label: m.settings_export_backup(),
      save: () => {
        if (collections) {
          share(
            `aqmoney-backup-${today}.json`,
            backupJson((name) => collections[name].toArray, new Date()),
            "application/json",
          );
        }
      },
    },
  ];
  return (
    <Group inset={SETTING_INSET}>
      {files.map(({ label, save }) => (
        <SettingRow
          key={label}
          icon="document-text"
          label={label}
          end={<Icon name="share-outline" size={20} color={theme.muted} />}
          onPress={save}
        />
      ))}
    </Group>
  );
}

const share = (name: string, text: string, type: string) =>
  void exportFile(name, text, type).catch(() =>
    showToast({ title: m.auth_error_unknown(), tone: "error" }),
  );

function Restore() {
  const restore = useRestoreBackup();
  const zenmoney = useBackend() === "zenmoney";
  return (
    <View>
      <GroupHeading title={m.restore_heading()} />
      <View style={{ paddingHorizontal: GUTTER }}>
        <RestoreBackup
          description={zenmoney ? m.restore_zenmoney_description() : undefined}
          restore={async (file) => {
            await restore.mutateAsync(file);
          }}
          onRestored={() => showToast({ title: m.restore_done(), tone: "success" })}
        />
      </View>
    </View>
  );
}
