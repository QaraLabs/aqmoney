import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AccountGroups } from "#/components/account-groups.tsx";
import { Amount } from "#/components/amount.tsx";
import { RoundButton } from "#/components/button.tsx";
import { Chip } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { PressRow, RowText } from "#/components/row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useTheme } from "#/lib/theme.ts";
import { setFilters, useList } from "#/lib/view.ts";

/** Every account, savings and debts too: the row over the list has only the daily ones. */
export default function AccountsSheet() {
  return <WithLedger>{({ ledger }) => <Accounts ledger={ledger} />}</WithLedger>;
}

function Accounts({ ledger }: { ledger: Ledger }) {
  const panel = useAccountsPanel(ledger);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const hidden = useSelector(hiddenGroups.atom).includes("accounts");
  const everything = !useList().filters.accounts?.length;
  const balance = panel.balance.money;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <SheetHeader title={m.accounts_title()} onClose={() => router.back()}>
        <RoundButton
          name="add"
          label={m.account_new()}
          onPress={() => router.push("/account/new")}
        />
      </SheetHeader>
      {/* from one account back to all of them */}
      <Group sheet style={{ paddingBottom: 24 }}>
        <PressRow
          accessibilityState={{ selected: everything }}
          onPress={() => {
            setFilters({ accounts: undefined });
            router.dismissTo("/");
          }}
          style={[{ minHeight: 54 }, everything && { backgroundColor: theme.selected }]}
        >
          <Chip size={32} color={theme.raised} ink={theme.text} icon="wallet" />
          <RowText title={m.accounts_balance()} />
          <Amount
            value={balance}
            currency={ledger.currencyOf(balance.instrument)}
            weight="semibold"
            hidden={hidden}
            style={{ maxWidth: "55%" }}
          />
        </PressRow>
      </Group>
      <AccountGroups panel={panel} ledger={ledger} />
    </ScrollView>
  );
}
