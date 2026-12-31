import { useSelector } from "@tanstack/react-store";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  accountDeletable,
  accountEdits,
  accountFields,
  editedRows,
  forgetAccountIcon,
  reserveSuffix,
} from "@aqmoney/core/accounts-panel/edit-account.ts";
import type { AccountEdits } from "@aqmoney/core/accounts-panel/edit-account.ts";
import { parseSyncIds } from "@aqmoney/core/accounts-panel/sync-ids.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { hiddenGroups, transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import {
  accountGroup,
  useDeleteAccount,
  useSaveAccount,
} from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccount } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { referrersOf } from "@aqmoney/core/shared/api/zenmoney/references.ts";
import { useReplica } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useMoneyText } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Gone } from "#/components/gone.tsx";
import { Group, OnSheet } from "#/components/group.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { shownBalance } from "#/lib/data.ts";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { canSetBalance } from "#/lib/use-account-settings.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { openAccount, setFilters, useList } from "#/lib/view.ts";

/** An account's settings: its name, what it counts in, and whether it is still used. */
export default function AccountSheet() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>
        {({ ledger }) => {
          const account = ledger.accountsById.get(id);
          return account ? (
            <Form account={shownAccount(account, ledger.joined)} ledger={ledger} />
          ) : (
            <Gone />
          );
        }}
      </WithLedger>
    </View>
  );
}

function Form({ account: current, ledger }: { account: Account; ledger: Ledger }) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const replica = useReplica();
  const { filters } = useList();
  const save = useSaveAccount();
  const remove = useDeleteAccount();
  useLocale();
  // a sync while the reader types changes nothing under their hands
  const [account] = useState(current);
  const [saved] = useState(() => accountEdits(account, ledger));
  const [deletable] = useState(() =>
    accountDeletable(account, ledger, referrersOf(replica().collections)),
  );
  const usual = useSelector(transactionAccount.atom) === account.id;
  const [starts, setStarts] = useState(usual);
  const [edits, setEdits] = useState(saved);
  const [tried, setTried] = useState(false);
  const change = (next: Partial<AccountEdits>) => setEdits((now) => ({ ...now, ...next }));
  const fields = accountFields(account, edits, ledger);

  const hidden = useSelector(hiddenGroups.atom).includes(accountGroup(current));
  const money = useMoneyText(ledger);

  const unnamed = edits.title.trim() === "";
  const misread = edits.digits !== saved.digits && parseSyncIds(edits.digits) === undefined;
  // its balance can be set from here, and must not go back to what it was when the sheet opened
  const { balance, startBalance } = current;
  const rows =
    unnamed || misread ? [] : editedRows({ ...account, balance, startBalance }, edits, ledger);
  const dirty = unnamed || misread || rows.length > 0 || starts !== usual;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  const submit = () => {
    if (unnamed || misread) {
      refused();
      return setTried(true);
    }
    if (rows.length > 0) {
      undoneIfRefused(save.mutateAsync(rows), m.editor_save_failed());
    }
    // new transactions cannot start on a closed account
    const start = starts && !edits.archive;
    if (start !== usual) {
      transactionAccount.set(start ? account.id : "");
    }
    if (dirty) {
      succeeded();
    }
    router.back();
  };
  const erase = () => {
    undoneIfRefused(
      remove.mutateAsync(account).then(() => forgetAccountIcon(account.id)),
      m.editor_delete_failed(),
    );
    if (openAccount(filters, ledger)?.id === account.id) {
      setFilters({ accounts: undefined });
    }
    router.back();
  };
  const ask = () =>
    Alert.alert(m.confirm_delete_title({ name: account.title }), m.account_delete_description(), [
      { text: m.cancel(), style: "cancel" },
      { text: m.editor_delete(), style: "destructive", onPress: erase },
    ]);

  return (
    <OnSheet value>
      <SheetHeader title={m.account_edit()} onClose={() => router.back()} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ gap: 24, paddingTop: 6, paddingBottom: 24 }}
      >
        <View style={{ gap: 18, paddingHorizontal: GUTTER }}>
          <Field
            label={m.account_name()}
            value={edits.title}
            onChangeText={(title) => change({ title })}
            autoCapitalize="sentences"
            returnKeyType="done"
            error={tried && unnamed ? m.name_required() : undefined}
          />
          {fields.digits && (
            <Field
              label={m.account_digits()}
              value={edits.digits}
              onChangeText={(digits) => change({ digits })}
              keyboardType="numbers-and-punctuation"
              autoComplete="off"
              returnKeyType="done"
              error={tried && misread ? m.account_digits_invalid() : undefined}
            >
              <AppText size="label" tone="muted">
                {m.account_digits_description()}
              </AppText>
            </Field>
          )}
        </View>
        {canSetBalance(current, ledger) && !hidden && (
          <Group>
            <SettingRow
              label={m.accounts_balance()}
              value={money(shownBalance(current, ledger).balance)}
              onPress={() => router.push({ pathname: "/balance/[id]", params: { id: current.id } })}
            />
          </Group>
        )}
        <Group>
          {!edits.archive && (
            <SwitchRow label={m.account_use_for_new()} value={starts} onChange={setStarts} />
          )}
          <SwitchRow
            label={m.account_include_in_balance()}
            value={!edits.reserved && edits.inBalance}
            disabled={edits.reserved}
            onChange={(inBalance) => change({ inBalance })}
          />
          {fields.savings && (
            <SwitchRow
              label={m.account_mark_savings()}
              value={!edits.reserved && edits.savings}
              disabled={edits.reserved}
              onChange={(savings) => change({ savings })}
            />
          )}
          <SwitchRow
            label={m.accounts_archived()}
            value={edits.archive}
            onChange={(archive) => change({ archive })}
          />
        </Group>
        {fields.reserved && (
          <Group note={m.account_reserve_description({ suffix: reserveSuffix(account).trim() })}>
            <SwitchRow
              label={m.account_reserve()}
              value={edits.reserved}
              onChange={(reserved) => change({ reserved })}
            />
          </Group>
        )}
        {deletable && (
          <Group>
            <PressRow onPress={ask}>
              <AppText tone="negative">{m.editor_delete()}</AppText>
            </PressRow>
          </Group>
        )}
      </ScrollView>
      <View
        style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 6) }}
      >
        <Button onPress={submit}>{m.editor_save()}</Button>
      </View>
    </OnSheet>
  );
}
