import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { Alert, Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import {
  useDeleteTransaction,
  useSaveTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { paymentAmount, paymentTransaction } from "#/automation/payments.ts";
import type { Verdict } from "#/automation/payments.ts";
import {
  allowAccount,
  denyAccount,
  markPayment,
  shortcutAccountsAtom,
} from "#/automation/store.ts";
import { useReview, useVerdicts } from "#/automation/use-payments.ts";
import { useMoneyText } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast, undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useLocale } from "#/lib/use-locale.ts";

/** Payments that Shortcuts adds by itself: which accounts it may, how to set it up, and what needs a look. */
export default function Automation() {
  useLocale();
  const insets = useSafeAreaInsets();
  return (
    <StackScreen title={m.automation_title()}>
      <WithLedger>
        {({ ledger }) => (
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
          >
            <Review ledger={ledger} />
            <Accounts ledger={ledger} />
            <Steps title={m.automation_wallet()}>{m.automation_wallet_help()}</Steps>
            <Steps title={m.automation_bank()}>{m.automation_bank_help()}</Steps>
            <View style={{ gap: 14, paddingHorizontal: GUTTER }}>
              <Button onPress={openShortcuts}>{m.automation_open()}</Button>
              <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER }}>
                {m.automation_note()}
              </AppText>
            </View>
          </ScrollView>
        )}
      </WithLedger>
    </StackScreen>
  );
}

const openShortcuts = () =>
  void Linking.openURL("shortcuts://create-automation").catch(() =>
    showToast({ title: m.automation_no_shortcuts(), tone: "error" }),
  );

function Steps({ title, children }: { title: string; children: string }) {
  return (
    <Group title={title}>
      <AppText style={{ paddingHorizontal: GUTTER, paddingVertical: 12 }}>{children}</AppText>
    </Group>
  );
}

function Accounts({ ledger }: { ledger: Ledger }) {
  const allowed = useSelector(shortcutAccountsAtom);
  return (
    <Group title={m.automation_access()} note={m.automation_privacy()}>
      {ledger.accounts
        .filter(
          (account) =>
            account.type !== "debt" &&
            otherHolder(account, ledger.users, ledger.user.id) === undefined,
        )
        .map(({ id, title }) => (
          <SwitchRow
            key={id}
            label={title}
            value={allowed.some((each) => each.id === id)}
            onChange={(on) => (on ? allowAccount(id, title) : denyAccount(id))}
          />
        ))}
    </Group>
  );
}

function Review({ ledger }: { ledger: Ledger }) {
  const locale = useLocale();
  const router = useRouter();
  const text = useMoneyText(ledger);
  const waiting = useReview(ledger);
  const { history = [] } = useVerdicts(ledger);
  const { mutateAsync: save } = useSaveTransaction();
  const { mutateAsync: remove } = useDeleteTransaction();

  const why = (verdict: Verdict) => {
    if (verdict.type === "duplicate") {
      const { match } = verdict;
      const payee = match?.payee ?? match?.originalPayee;
      return [
        m.automation_duplicate(),
        match && formatShortDate(match.date, locale, dateOf(match.date)),
        payee,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return { refund: m.automation_refund, transfer: m.automation_transfer, expense: unknown }[
      verdict.payment.kind
    ]();
  };
  const open = (verdict: Verdict) => {
    const { payment } = verdict;
    const settle = () => markPayment(payment.id, "settled");
    const kept = verdict.type === "duplicate" ? verdict.match?.id : undefined;
    const drop = () => markPayment(payment.id, "settled", kept);
    const discard = { text: m.automation_skip(), style: "destructive", onPress: drop } as const;
    const cancel = { text: m.cancel(), style: "cancel" } as const;
    const title = payment.merchant || m.automation_check();
    if (verdict.type !== "duplicate") {
      const check = () =>
        router.push({
          pathname: "/transaction/[id]",
          params: { id: "new", payment: payment.id },
        });
      return Alert.alert(title, why(verdict), [
        { text: m.automation_check(), onPress: check },
        discard,
        cancel,
      ]);
    }
    const own = history.find((t) => t.id === payment.id);
    if (own) {
      return Alert.alert(title, `${why(verdict)}\n\n${m.automation_merge_detail()}`, [
        { text: m.automation_keep(), onPress: settle },
        {
          text: m.automation_merge(),
          style: "destructive",
          onPress: () => undoneIfRefused(remove(own).then(drop), m.editor_delete_failed()),
        },
        cancel,
      ]);
    }
    const add = () => {
      const amount = paymentAmount(payment, ledger);
      const transaction = amount && paymentTransaction(payment, amount, history, ledger);
      if (transaction) {
        undoneIfRefused(save(transaction).then(settle), m.editor_save_failed());
      }
    };
    Alert.alert(title, why(verdict), [
      { text: m.automation_import(), onPress: add },
      discard,
      cancel,
    ]);
  };

  return (
    <Group title={m.automation_review()}>
      {waiting.map((verdict) => {
        const { payment } = verdict;
        const amount = paymentAmount(payment, ledger);
        return (
          <SettingRow
            key={payment.id}
            label={payment.merchant || formatShortDate(payment.date, locale, dateOf(payment.date))}
            detail={why(verdict)}
            value={amount ? text(amount) : undefined}
            onPress={() => open(verdict)}
          />
        );
      })}
    </Group>
  );
}

const unknown = () => m.automation_unknown();
