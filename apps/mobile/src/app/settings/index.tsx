import { useSelector } from "@tanstack/react-store";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import {
  currencyFormat,
  includeCreditPayments,
  transactionAccount,
} from "@aqmoney/core/lib/device-preferences.ts";
import { changeLocale } from "@aqmoney/core/lib/locale.ts";
import { CURRENCY_FORMATS, formatMoney, money } from "@aqmoney/core/lib/money.ts";
import { changeTheme, themeAtom } from "@aqmoney/core/lib/theme.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import {
  useBackend,
  useIsMainUser,
  useSession,
  useSignOut,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncNow, useSyncStatus } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { locales } from "@aqmoney/core/shared/i18n/runtime.js";
import { useSyncLabel } from "@aqmoney/core/sync-status/use-sync-label.ts";

import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { MenuRow, SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { CurrencyPicker } from "#/editor/pickers.tsx";
import { useLocale } from "#/lib/use-locale.ts";
import { resetView } from "#/lib/view.ts";
import { useUserSettings } from "#/settings/save-user.ts";
import { TokenSection } from "#/settings/token-section.tsx";

const SOURCE = "https://github.com/QaraLabs/aqmoney";

export default function Settings() {
  useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ledger } = useLedger();
  const demo = useSession() === "demo";
  return (
    <StackScreen
      title={m.nav_settings()}
      actions={[
        {
          type: "button",
          label: m.close(),
          icon: { type: "sfSymbol", name: "xmark" },
          onPress: () => router.back(),
        },
      ]}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        {!demo && <SyncSection />}
        <AppSection ledger={ledger} />
        {ledger && <MoneySection ledger={ledger} />}
        <DataSection demo={demo} />
        <AccountSection demo={demo} />
      </ScrollView>
    </StackScreen>
  );
}

function SyncSection() {
  const { status, label, warning } = useSyncLabel();
  const sync = useSyncNow();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingHorizontal: GUTTER,
        paddingVertical: 8,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AppText size="label" tone={status.error ? "caution" : "muted"}>
          {label}
        </AppText>
        {warning && (
          <AppText size="label" tone="caution">
            {warning}
          </AppText>
        )}
      </View>
      <Button
        small
        variant="secondary"
        icon="sync"
        busy={status.syncing}
        onPress={() => sync.mutate()}
      >
        {status.error ? m.sync_retry() : m.sync_now()}
      </Button>
    </View>
  );
}

const EXAMPLE = 123_456.78;

function AppSection({ ledger }: { ledger: Ledger | null | undefined }) {
  const locale = useLocale();
  const theme = useSelector(themeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger?.currencyOf(ledger.currency) ?? { shortTitle: "KZT" };
  const example = money(EXAMPLE, ledger?.currency ?? 0);
  return (
    <Group title={m.settings_group_app()} inset={SETTING_INSET}>
      <MenuRow
        icon="contrast"
        label={m.theme_label()}
        value={theme}
        options={[
          { value: "system", label: m.theme_system() },
          { value: "light", label: m.theme_light() },
          { value: "dark", label: m.theme_dark() },
        ]}
        onChange={changeTheme}
      />
      <MenuRow
        icon="language"
        label={m.language_label()}
        value={locale}
        // each named in itself, so a reader finds theirs in any language
        options={locales.map((each) => ({
          value: each,
          label: m.language_name({}, { locale: each }),
        }))}
        onChange={changeLocale}
      />
      <MenuRow
        icon="cash"
        label={m.settings_currency_format()}
        value={format}
        options={CURRENCY_FORMATS.map((option) => ({
          value: option,
          label:
            option === "auto"
              ? m.settings_transaction_account_auto()
              : formatMoney(example, currency, locale, { format: option }),
        }))}
        onChange={currencyFormat.set}
      />
    </Group>
  );
}

const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));

function MoneySection({ ledger }: { ledger: Ledger }) {
  const router = useRouter();
  const save = useUserSettings(ledger);
  const configured = useSelector(transactionAccount.atom);
  const withRepayments = useSelector(includeCreditPayments.atom);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const accounts = [
    { value: "", label: m.settings_transaction_account_auto() },
    ...shownAccounts(ledger.accounts, ledger.joined)
      .filter((account) => account.type !== "debt")
      .map((account) => ({ value: account.id, label: account.title })),
  ];
  return (
    <>
      <Group title={m.settings_group_money()} inset={SETTING_INSET}>
        <SettingRow
          icon="globe"
          label={m.settings_main_currency()}
          value={ledger.currencyOf(ledger.currency).shortTitle}
          onPress={() => setPickingCurrency(true)}
        />
        <MenuRow
          icon="calendar"
          label={m.settings_month_start()}
          value={String(ledger.user.monthStartDay)}
          options={DAYS.map((day) => ({ value: day, label: day }))}
          onChange={(day) => save({ monthStartDay: Number(day) })}
        />
        <MenuRow
          icon="wallet"
          label={m.settings_transaction_account()}
          value={accounts.some(({ value }) => value === configured) ? configured : ""}
          options={accounts}
          onChange={transactionAccount.set}
        />
        <SwitchRow
          icon="card"
          label={m.overview_include_credit_payments()}
          detail={m.settings_layout_repayments_description()}
          value={withRepayments}
          onChange={includeCreditPayments.set}
        />
        <SettingRow
          icon="swap-horizontal"
          label={m.settings_rates()}
          onPress={() => router.push("/settings/rates")}
        />
      </Group>
      <CurrencyPicker
        open={pickingCurrency}
        account={ledger.currency}
        value={ledger.currency}
        ledger={ledger}
        onChange={(currency) => {
          if (currency !== ledger.currency) {
            save({ currency });
          }
        }}
        onClose={() => setPickingCurrency(false)}
      />
    </>
  );
}

/** The actions for Shortcuts are for iOS 27 and later (shortcuts/PaymentsModule.swift). */
const AUTOMATION = Number.parseInt(String(Platform.Version), 10) >= 27;

function DataSection({ demo }: { demo: boolean }) {
  const router = useRouter();
  const linkable = useBackend() === "aqmoney";
  const main = useIsMainUser();
  return (
    <Group title={m.settings_section_data()} inset={SETTING_INSET}>
      {!demo && (
        <SettingRow
          icon="phone-portrait"
          label={m.setup_title()}
          onPress={() => router.push("/settings/devices")}
        />
      )}
      {!demo && AUTOMATION && (
        <SettingRow
          icon="flash"
          label={m.automation_title()}
          onPress={() => router.push("/settings/automation")}
        />
      )}
      {linkable && main && (
        <SettingRow
          icon="link"
          label={m.zsync_card_title()}
          onPress={() => router.push("/settings/zenmoney")}
        />
      )}
      <SettingRow
        icon="document"
        label={m.settings_section_files()}
        onPress={() => router.push("/settings/files")}
      />
    </Group>
  );
}

function AccountSection({ demo }: { demo: boolean }) {
  const signOut = useSignOut();
  const { queued } = useSyncStatus();
  const backend = useBackend();
  const leave = () =>
    // this screen is gone before it is done, and `mutate` drops its callbacks with it
    void signOut.mutateAsync().then(resetView, () =>
      showToast({
        title: m.sign_out_failed(),
        description: m.auth_error_storage(),
        tone: "error",
      }),
    );
  const ask = () =>
    Alert.alert(
      m.sign_out_title(),
      [m.sign_out_description(), queued > 0 && m.sign_out_unsent({ count: queued })]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: m.cancel(), style: "cancel" },
        { text: m.sign_out(), style: "destructive", onPress: leave },
      ],
    );
  return (
    <Group
      title={m.settings_account()}
      note={m.settings_version({ version: Constants.expoConfig?.version ?? "" })}
    >
      {backend === "zenmoney" && <TokenSection />}
      <PressRow disabled={signOut.isPending} onPress={demo ? leave : ask}>
        <AppText tone={demo ? "text" : "negative"} style={{ flex: 1 }}>
          {demo ? m.demo_leave() : m.sign_out()}
        </AppText>
        {signOut.isPending && <ActivityIndicator size="small" />}
      </PressRow>
      <SettingRow label={m.settings_source()} onPress={() => void openBrowserAsync(SOURCE)} />
    </Group>
  );
}
