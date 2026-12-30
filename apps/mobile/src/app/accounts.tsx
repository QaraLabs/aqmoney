import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AccountGroups } from "#/components/account-groups.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";

/** Every account, savings and debts too: the row over the list has only the daily ones. */
export default function AccountsSheet() {
  return <WithLedger>{({ ledger }) => <Accounts ledger={ledger} />}</WithLedger>;
}

function Accounts({ ledger }: { ledger: Ledger }) {
  const panel = useAccountsPanel(ledger);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <SheetHeader title={m.accounts_title()} onClose={() => router.back()} />
      <AccountGroups panel={panel} ledger={ledger} sheet />
    </ScrollView>
  );
}
