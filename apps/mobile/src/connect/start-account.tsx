import type { Start } from "@aqmoney/engine/account/OpenAccount.ts";
import { useMutation } from "@tanstack/react-query";
import { getLocales } from "expo-localization";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { firstCurrency, useDictionary } from "@aqmoney/core/connect/dictionary.ts";
import type { Dictionary } from "@aqmoney/core/connect/dictionary.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { foldPayee } from "@aqmoney/core/lib/merchant-usage.ts";
import {
  useEnableMirror,
  useMakeAccount,
  useStartAccount,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";

import { Button } from "#/components/button.tsx";
import { Group, GroupRow } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { RestoreBackup } from "./restore-backup.tsx";
import { offerSpareKey } from "./spare-key.tsx";
import { TokenField } from "./token-field.tsx";

type SourceKind = "nothing" | "zenmoney" | "backup";
const SOURCES = [
  ["nothing", m.create_from_nothing],
  ["zenmoney", m.create_from_zenmoney],
  ["backup", m.create_from_backup],
] as const;

interface Account {
  /** Of the account; a new one is made there. */
  server: string;
  /** Of one that was made already and has nothing in it. */
  made: Required<SignIn> | undefined;
  onMade: (signIn: Required<SignIn>) => void;
  onOpened: () => void;
}

interface FormProps extends Account {
  /** The main currency: a copy brings its own, and until then the account has the likeliest. */
  currency: number;
}

/** Makes the account, unless an earlier try or this reader did, then fills it and opens it. */
function useNewAccount({ server, made, onMade }: Pick<Account, "server" | "made" | "onMade">) {
  const make = useMakeAccount();
  const start = useStartAccount();
  const language = useLocale();
  return useMutation({
    mutationFn: async (source: Omit<Start, "language">) => {
      const account = made ?? (await make.mutateAsync(server)).signIn;
      onMade(account);
      await start.mutateAsync({ signIn: account, language, ...source });
      offerSpareKey();
    },
  });
}

/**
 * What a new account starts with: the usual categories, a copy of a ZenMoney account, or a backup. All of it happens
 * on this device, and the account opens when it is done.
 */
export function StartAccount({
  server,
  signIn,
  onOpened,
}: {
  server: string;
  signIn?: Required<SignIn> | undefined;
  onOpened: () => void;
}) {
  const theme = useTheme();
  const [source, setSource] = useState<SourceKind>("nothing");
  const [made, setMade] = useState(signIn);
  const dictionary = useDictionary(server);

  return (
    <>
      <View style={{ gap: 6 }}>
        <AppText size="screen" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>
          {m.create_title()}
        </AppText>
        {source === "nothing" && <AppText tone="muted">{m.create_description()}</AppText>}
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
          <Source
            source={source}
            server={server}
            made={made}
            onMade={setMade}
            dictionary={dictionary.data}
            onOpened={onOpened}
          />
          <View style={{ alignItems: "center", gap: 4 }}>
            {SOURCES.map(
              ([other, label]) =>
                other !== source && (
                  <Button key={other} small variant="quiet" onPress={() => setSource(other)}>
                    {label()}
                  </Button>
                ),
            )}
          </View>
        </>
      )}
    </>
  );
}

function Source({
  source,
  dictionary,
  ...account
}: Account & {
  source: SourceKind;
  dictionary: Dictionary;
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
      return <FromZenMoney {...account} currency={currency} />;
    case "backup":
      return <FromBackup {...account} currency={currency} />;
    default:
      return (
        <FromNothing
          {...account}
          currency={currency}
          instruments={dictionary.instruments}
          onCurrency={setCurrency}
        />
      );
  }
}

function FromNothing({
  currency,
  instruments,
  onCurrency,
  onOpened,
  ...account
}: FormProps & {
  instruments: Dictionary["instruments"];
  onCurrency: (currency: number) => void;
}) {
  const start = useNewAccount(account);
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
        </Group>
      </View>
      {start.error && <Notice title={m.create_failed()}>{aqmoneyErrorMessage(start.error)}</Notice>}
      <Button
        busy={start.isPending}
        disabled={start.isPending}
        onPress={() => void start.mutateAsync({ currency }).then(onOpened, () => {})}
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

function FromZenMoney({ currency, onOpened, ...account }: FormProps) {
  const start = useNewAccount(account);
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
    const opened = await start.mutateAsync({ currency, zenmoneyToken }).then(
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

function FromBackup({ currency, onOpened, ...account }: FormProps) {
  const start = useNewAccount(account);
  return (
    <RestoreBackup
      restore={(backup) => start.mutateAsync({ currency, backup })}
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
