import { useSelector } from "@tanstack/react-store";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyFormat, transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import { changeLocale } from "@aqmoney/core/lib/locale.ts";
import { CURRENCY_FORMATS, formatMoney, money } from "@aqmoney/core/lib/money.ts";
import { privacyPage, REPOSITORY } from "@aqmoney/core/lib/repository.ts";
import { changeTheme, themeAtom } from "@aqmoney/core/lib/theme.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import {
  useBackend,
  useIsOwner,
  useSession,
  useSignOut,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncNow, useSyncStatus } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { useUsers } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { locales } from "@aqmoney/core/shared/i18n/runtime.js";
import { useSyncLabel } from "@aqmoney/core/sync-status/use-sync-label.ts";

import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { barButton, StackScreen } from "#/components/screen.tsx";
import { MenuRow, SETTING_INSET, SettingRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { CurrencyPicker } from "#/editor/pickers.tsx";
import { useLocale } from "#/lib/use-locale.ts";
import { resetView } from "#/lib/view.ts";
import { useUserSettings } from "#/settings/save-user.ts";
import { TokenSection } from "#/settings/token-section.tsx";

export default function Settings() {
  useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ledger } = useLedger();
  const demo = useSession() === "demo";
  return (
    <StackScreen
      title={m.nav_settings()}
      actions={[barButton(m.close(), "xmark", () => router.back())]}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        {!demo && <SyncSection />}
        <AppearanceSection />
        {ledger && (
          <>
            <CurrencySection ledger={ledger} />
            <ReportsSection ledger={ledger} />
          </>
        )}
        <DataSection demo={demo} />
        <AccountSection demo={demo} />
        <AboutSection />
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

function AppearanceSection() {
  const locale = useLocale();
  const theme = useSelector(themeAtom);
  return (
    <Group title={m.settings_appearance()} inset={SETTING_INSET}>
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
    </Group>
  );
}

const EXAMPLE = 123_456.78;
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));

function CurrencySection({ ledger }: { ledger: Ledger }) {
  const locale = useLocale();
  const router = useRouter();
  const save = useUserSettings(ledger);
  const format = useSelector(currencyFormat.atom);
  const [picking, setPicking] = useState(false);
  const currency = ledger.currencyOf(ledger.currency);
  const example = money(EXAMPLE, ledger.currency);
  return (
    <>
      <Group title={m.settings_zenmoney()} inset={SETTING_INSET}>
        <SettingRow
          icon="cash"
          label={m.settings_main_currency()}
          value={currency.shortTitle}
          onPress={() => setPicking(true)}
        />
        <MenuRow
          icon="number-circle"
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
        <SettingRow
          icon="swap-circle"
          label={m.settings_rates()}
          onPress={() => router.push("/settings/rates")}
        />
        <MenuRow
          icon="calendar-filled"
          label={m.settings_month_start()}
          value={String(ledger.user.monthStartDay)}
          options={DAYS.map((day) => ({ value: day, label: day }))}
          onChange={(day) => save({ monthStartDay: Number(day) })}
        />
      </Group>
      <CurrencyPicker
        open={picking}
        account={ledger.currency}
        value={ledger.currency}
        ledger={ledger}
        onChange={(next) => {
          if (next !== ledger.currency) {
            save({ currency: next });
          }
        }}
        onClose={() => setPicking(false)}
      />
    </>
  );
}

function ReportsSection({ ledger }: { ledger: Ledger }) {
  const router = useRouter();
  const configured = useSelector(transactionAccount.atom);
  const accounts = [
    { value: "", label: m.settings_transaction_account_auto() },
    ...shownAccounts(ledger.accounts, ledger.joined)
      .filter((account) => account.type !== "debt")
      .map((account) => ({ value: account.id, label: account.title })),
  ];
  return (
    <Group title={m.settings_layout_reports_transactions()} inset={SETTING_INSET}>
      <MenuRow
        icon="wallet"
        label={m.settings_transaction_account()}
        value={accounts.some(({ value }) => value === configured) ? configured : ""}
        options={accounts}
        onChange={transactionAccount.set}
      />
      <SettingRow
        icon="pie-chart"
        label={m.settings_layout_reports()}
        onPress={() => router.push("/settings/reports")}
      />
      <SettingRow
        icon="flask"
        label={m.settings_labs()}
        onPress={() => router.push("/settings/labs")}
      />
    </Group>
  );
}

/** The actions for Shortcuts are for iOS 27 and later (shortcuts/PaymentsModule.swift). */
const AUTOMATION = Number.parseInt(String(Platform.Version), 10) >= 27;

function DataSection({ demo }: { demo: boolean }) {
  const router = useRouter();
  const linkable = useBackend() === "aqmoney";
  const owner = useIsOwner();
  return (
    <Group title={m.settings_section_data()} inset={SETTING_INSET}>
      {!demo && (
        <SettingRow
          icon="sync-circle"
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
      {linkable && owner && (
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
  const router = useRouter();
  const signOut = useSignOut();
  const { queued } = useSyncStatus();
  const backend = useBackend();
  const owner = useIsOwner();
  const { data: users } = useUsers();

  const leave = () =>
    // this screen is gone before it is done, and `mutate` drops its callbacks with it
    void signOut.mutateAsync().then(resetView, () =>
      showToast({
        title: m.sign_out_failed(),
        description: m.auth_error_storage(),
        tone: "error",
      }),
    );
  const aqmoney = !demo && backend === "aqmoney";
  const token = !demo && backend === "zenmoney";
  const showKey = () => router.push("/settings/account-key");
  const ask = () =>
    Alert.alert(
      m.sign_out_title(),
      [
        m.sign_out_description(),
        // no passkey brings anybody back into this app
        aqmoney && m.sign_out_key(),
        queued > 0 && m.sign_out_unsent({ count: queued }),
      ]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: m.cancel(), style: "cancel" },
        ...(aqmoney ? [{ text: m.account_key_show(), onPress: showKey }] : []),
        { text: m.sign_out(), style: "destructive", onPress: leave },
      ],
    );
  const showMembers = aqmoney || (token && (users?.length ?? 0) >= 2);

  return (
    <Group
      title={m.settings_account()}
      note={token ? m.token_warning() : undefined}
      inset={SETTING_INSET}
    >
      {!demo && (
        <SettingRow
          icon="lock-closed"
          label={m.settings_security()}
          onPress={() => router.push("/settings/security")}
        />
      )}
      {aqmoney && <SettingRow icon="key" label={m.account_key()} onPress={showKey} />}
      {showMembers && (
        <SettingRow
          icon="people"
          label={m.settings_members()}
          onPress={() => router.push("/settings/members")}
        />
      )}
      {aqmoney && (
        <SettingRow
          icon="sparkles"
          label={m.assistants_title()}
          onPress={() => router.push("/settings/assistants")}
        />
      )}
      {token && <TokenSection />}
      <SettingRow
        icon="log-out"
        label={demo ? m.demo_leave() : m.sign_out()}
        tone={demo ? "text" : "negative"}
        disabled={signOut.isPending}
        end={signOut.isPending && <ActivityIndicator size="small" />}
        onPress={demo ? leave : ask}
      />
      {aqmoney && (
        <SettingRow
          icon="trash"
          label={owner ? m.account_delete() : m.account_leave()}
          tone="negative"
          onPress={() => router.push("/settings/delete-account")}
        />
      )}
    </Group>
  );
}

function AboutSection() {
  const build = Constants.platform?.ios?.buildNumber;
  const version = Constants.expoConfig?.version ?? "";
  return (
    <Group title={m.settings_about()} inset={SETTING_INSET}>
      <SettingRow
        icon="information-circle"
        label={m.settings_version_label()}
        value={build ? `${version} (${build})` : version}
        disabled
        end={null}
      />
      <SettingRow
        icon="logo-github"
        label={m.settings_source()}
        onPress={() => void openBrowserAsync(REPOSITORY)}
      />
      <SettingRow
        icon="hand-left"
        label={m.settings_privacy()}
        onPress={() => void openBrowserAsync(privacyPage())}
      />
    </Group>
  );
}
