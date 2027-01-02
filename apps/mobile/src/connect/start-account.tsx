import { getLocales } from "expo-localization";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { firstCurrency, useDictionary } from "@aqmoney/core/connect/dictionary.ts";
import type { Dictionary } from "@aqmoney/core/connect/dictionary.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { changeLocale } from "@aqmoney/core/lib/locale.ts";
import { foldPayee } from "@aqmoney/core/lib/merchant-usage.ts";
import { useEnableMirror, useStartAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { locales } from "@aqmoney/core/shared/i18n/runtime.js";
import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";

import { Button } from "#/components/button.tsx";
import { Group, GroupRow } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { MenuRow, SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { RestoreBackup } from "./restore-backup.tsx";
import { TokenField } from "./token-field.tsx";

type SourceKind = "nothing" | "zenmoney" | "backup";

/**
 * What a new account starts with: the usual categories, a copy of a ZenMoney account, or a backup. All of it happens
 * on this device, and the account opens when it is done.
 */
export function StartAccount({
  signIn,
  onOpened,
}: {
  signIn: Required<SignIn>;
  onOpened: () => void;
}) {
  const theme = useTheme();
  const [source, setSource] = useState<SourceKind>("nothing");
  const dictionary = useDictionary(signIn);

  return (
    <>
      <View style={{ gap: 6 }}>
        <AppText size="screen" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>
          {m.create_title()}
        </AppText>
        <AppText tone="muted">{m.create_description()}</AppText>
      </View>
      {dictionary.isPending && (
        <View style={{ paddingVertical: 24, alignItems: "center" }}>
          <ActivityIndicator color={theme.muted} />
        </View>
      )}
      {dictionary.error && (
        <Notice
          title={m.create_failed()}
          action={
            <Button small variant="quiet" onPress={() => void dictionary.refetch()}>
              {m.sync_retry()}
            </Button>
          }
        >
          {aqmoneyErrorMessage(dictionary.error)}
        </Notice>
      )}
      {dictionary.data && (
        <>
          <Segmented
            label={m.create_title()}
            value={source}
            onChange={setSource}
            options={[
              { value: "nothing", label: m.create_from_nothing() },
              { value: "zenmoney", label: m.connect_backend_zenmoney() },
              { value: "backup", label: m.create_from_backup() },
            ]}
          />
          <Source
            source={source}
            signIn={signIn}
            dictionary={dictionary.data}
            onOpened={onOpened}
          />
        </>
      )}
    </>
  );
}

function Source({
  source,
  signIn,
  dictionary,
  onOpened,
}: {
  source: SourceKind;
  signIn: Required<SignIn>;
  dictionary: Dictionary;
  onOpened: () => void;
}) {
  const locale = useLocale();
  const [currency, setCurrency] = useState(() =>
    firstCurrency(
      dictionary,
      locale,
      getLocales().map((each) => each.languageTag),
    ),
  );
  switch (source) {
    case "zenmoney":
      return <FromZenMoney signIn={signIn} currency={currency} onOpened={onOpened} />;
    case "backup":
      return <FromBackup signIn={signIn} currency={currency} onOpened={onOpened} />;
    default:
      return (
        <FromNothing
          signIn={signIn}
          currency={currency}
          instruments={dictionary.instruments}
          onCurrency={setCurrency}
          onOpened={onOpened}
        />
      );
  }
}

function FromNothing({
  signIn,
  currency,
  instruments,
  onCurrency,
  onOpened,
}: {
  signIn: Required<SignIn>;
  currency: number;
  instruments: Dictionary["instruments"];
  onCurrency: (currency: number) => void;
  onOpened: () => void;
}) {
  const locale = useLocale();
  const start = useStartAccount();
  const [picking, setPicking] = useState(false);
  const selected = instruments.get(currency);

  return (
    <View style={{ gap: 16 }}>
      {/* Group applies its own horizontal gutter, so pull it flush with the surrounding form */}
      <View style={{ marginHorizontal: -GUTTER }}>
        <Group inset={SETTING_INSET}>
          <SettingRow
            icon="cash"
            label={m.settings_main_currency()}
            value={selected?.shortTitle ?? ""}
            disabled={start.isPending}
            onPress={() => setPicking(true)}
          />
          <MenuRow
            icon="language"
            label={m.language_label()}
            value={locale}
            options={locales.map((each) => ({
              value: each,
              label: m.language_name({}, { locale: each }),
            }))}
            onChange={changeLocale}
          />
        </Group>
      </View>
      {start.error && <Notice title={m.create_failed()}>{aqmoneyErrorMessage(start.error)}</Notice>}
      <Button
        busy={start.isPending}
        disabled={start.isPending}
        onPress={() =>
          void start.mutateAsync({ signIn, currency, language: locale }).then(onOpened, () => {})
        }
      >
        {start.isPending ? m.create_submitting() : m.connect_create_account()}
      </Button>
      <DictionaryCurrencyPicker
        open={picking}
        instruments={instruments}
        value={currency}
        onChange={onCurrency}
        onClose={() => setPicking(false)}
      />
    </View>
  );
}

function FromZenMoney({
  signIn,
  currency,
  onOpened,
}: {
  signIn: Required<SignIn>;
  currency: number;
  onOpened: () => void;
}) {
  const locale = useLocale();
  const start = useStartAccount();
  const enableMirror = useEnableMirror();
  const [token, setToken] = useState("");
  const [asked, setAsked] = useState(false);
  const [mirror, setMirror] = useState(false);

  const submit = async () => {
    setAsked(true);
    const zenmoneyToken = token.trim();
    if (zenmoneyToken === "" || start.isPending) {
      if (zenmoneyToken === "") {
        refused();
      }
      return;
    }
    const opened = await start
      .mutateAsync({ signIn, currency, language: locale, zenmoneyToken })
      .then(
        () => true,
        () => false,
      );
    if (!opened) {
      return;
    }
    if (mirror) {
      await enableMirror.mutateAsync(zenmoneyToken).catch((error: unknown) =>
        showToast({
          title: m.mirror_enable_failed(),
          description: mirrorErrorMessage(error),
          tone: "error",
        }),
      );
    }
    onOpened();
  };

  return (
    <View style={{ gap: 16 }}>
      <AppText size="label" tone="muted">
        {m.import_description()}
      </AppText>
      <TokenField
        value={token}
        onChange={setToken}
        disabled={start.isPending}
        missing={asked}
        onSubmit={() => void submit()}
      />
      <SwitchRow
        flush
        label={m.mirror_label()}
        detail={m.mirror_description()}
        value={mirror}
        disabled={start.isPending}
        onChange={setMirror}
      />
      {start.error && <Notice title={m.import_failed()}>{aqmoneyErrorMessage(start.error)}</Notice>}
      <Button busy={start.isPending} disabled={start.isPending} onPress={() => void submit()}>
        {start.isPending ? m.import_submitting() : m.import_submit()}
      </Button>
    </View>
  );
}

function FromBackup({
  signIn,
  currency,
  onOpened,
}: {
  signIn: Required<SignIn>;
  currency: number;
  onOpened: () => void;
}) {
  const locale = useLocale();
  const start = useStartAccount();
  return (
    <RestoreBackup
      restore={async (backup) => {
        await start.mutateAsync({ signIn, currency, language: locale, backup });
      }}
      onRestored={onOpened}
    />
  );
}

function DictionaryCurrencyPicker({
  open,
  instruments,
  value,
  onChange,
  onClose,
}: {
  open: boolean;
  instruments: Dictionary["instruments"];
  value: number;
  onChange: (id: number) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const items = useMemo(
    () =>
      [...instruments.values()]
        .sort(
          (a, b) =>
            (a.id === value ? 0 : 1) - (b.id === value ? 0 : 1) ||
            a.shortTitle.localeCompare(b.shortTitle, locale),
        )
        .map((each) => ({
          id: each.id,
          code: each.shortTitle,
          name: currencyName(each, locale),
        })),
    [instruments, value, locale],
  );
  const words = foldPayee(query);
  const shown = items.filter((each) => foldPayee(`${each.code} ${each.name}`).includes(words));
  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <PickerSheet open={open} title={m.settings_main_currency()} onClose={close}>
      <View style={{ flexDirection: "row", paddingHorizontal: GUTTER, paddingBottom: 8 }}>
        <SearchField value={query} onChange={setQuery} placeholder={m.editor_currency()} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(item) => String(item.id)}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={
          <AppText tone="muted" center style={{ padding: 40 }}>
            {m.create_currency_empty()}
          </AppText>
        }
        renderItem={({ item, index }) => (
          <GroupRow
            sheet
            first={index === 0}
            last={index === shown.length - 1}
            inset={GUTTER + 56 + 14}
          >
            <PressRow
              accessibilityState={{ selected: item.id === value }}
              onPress={() => {
                tick();
                onChange(item.id);
                close();
              }}
              style={{ paddingVertical: 6, minHeight: 48 }}
            >
              <AppText weight="medium" numberOfLines={1} style={{ width: 56 }}>
                {item.code}
              </AppText>
              <RowText title={item.name} />
              <View style={{ width: 22 }}>
                {item.id === value && (
                  <Icon name="checkmark" size={16} weight="semibold" color={theme.text} />
                )}
              </View>
            </PressRow>
          </GroupRow>
        )}
      />
    </PickerSheet>
  );
}
