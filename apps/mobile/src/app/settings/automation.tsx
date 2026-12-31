import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { shownTitle, sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import {
  useDeleteTransaction,
  useSaveTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { accountOptions } from "@aqmoney/core/transaction-editor/options.ts";

import { canonicalAccountId, eligibleCardAccounts, ownOpenAccounts } from "#/automation/match.ts";
import { paymentAmount, paymentTransaction } from "#/automation/payments.ts";
import type { Verdict } from "#/automation/payments.ts";
import {
  automationEnabledAtom,
  cardLinksAtom,
  installShortcut,
  markPayment,
  removeCardLink,
  saveCardLink,
  setAutomationEnabled,
} from "#/automation/store.ts";
import type { CardLink } from "#/automation/store.ts";
import { useReview, useVerdicts } from "#/automation/use-payments.ts";
import { Amount } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { AccountGlyph } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { Chevron, GUTTER, PressRow } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast, undoneIfRefused } from "#/components/toast.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AccountPicker } from "#/editor/pickers.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Payments that Shortcuts adds by itself: one-tap shortcut install, automatic card matching, and review. */
export default function Automation() {
  useLocale();
  const insets = useSafeAreaInsets();
  return (
    <StackScreen title={m.automation_title()}>
      <WithLedger>
        {({ ledger }) => (
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{ gap: 24, paddingTop: 12, paddingBottom: insets.bottom + 28 }}
          >
            <Review ledger={ledger} />
            <Hero ledger={ledger} />
            <ShortcutsSection ledger={ledger} />
            <LinkedCards ledger={ledger} />
            <AutoCards ledger={ledger} />
          </ScrollView>
        )}
      </WithLedger>
    </StackScreen>
  );
}

const openShortcuts = () =>
  void Linking.openURL("shortcuts://").catch(() =>
    showToast({ title: m.automation_no_shortcuts(), tone: "error" }),
  );

function useInstallShortcut(ledger: Ledger) {
  const enabled = useSelector(automationEnabledAtom);
  return async (kind: "wallet" | "bank", name: string) => {
    if (!enabled) {
      setAutomationEnabled(
        true,
        ownOpenAccounts(ledger).map(({ id, title }) => ({ id, label: title })),
      );
    }
    const opened = await installShortcut(kind, name).catch(() => false);
    if (!opened) {
      void Linking.openURL("shortcuts://create-automation").catch(() =>
        showToast({ title: m.automation_no_shortcuts(), tone: "error" }),
      );
    }
  };
}

/** Apple Settings-style hero card for one-tap Apple Pay setup. */
function Hero({ ledger }: { ledger: Ledger }) {
  const theme = useTheme();
  const install = useInstallShortcut(ledger);
  return (
    <Group>
      <View style={{ alignItems: "center", paddingHorizontal: 20, paddingVertical: 22, gap: 14 }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 15,
            borderCurve: "continuous",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.selected,
          }}
        >
          <Icon name="wallet" size={28} color={theme.text} />
        </View>
        <View style={{ alignItems: "center", gap: 4 }}>
          <AppText size="title" weight="semibold" center>
            {m.automation_wallet()}
          </AppText>
          <AppText size="label" tone="muted" center style={{ maxWidth: 300 }}>
            {m.automation_hero_body()}
          </AppText>
        </View>
        <View style={{ alignSelf: "stretch", paddingTop: 4 }}>
          <Button
            icon="card"
            onPress={() => void install("wallet", m.automation_shortcut_wallet_name())}
          >
            {m.automation_install_wallet()}
          </Button>
        </View>
      </View>
    </Group>
  );
}

function ShortcutsSection({ ledger }: { ledger: Ledger }) {
  const enabled = useSelector(automationEnabledAtom);
  const install = useInstallShortcut(ledger);
  return (
    <Group title={m.automation_access()} note={m.automation_wallet_help()} inset={SETTING_INSET}>
      <SwitchRow
        icon="flash"
        label={m.automation_enable()}
        value={enabled}
        onChange={(on) =>
          setAutomationEnabled(
            on,
            on ? ownOpenAccounts(ledger).map(({ id, title }) => ({ id, label: title })) : undefined,
          )
        }
      />
      <SettingRow
        icon="business"
        label={m.automation_install_bank()}
        detail={m.automation_bank_short()}
        onPress={() => void install("bank", m.automation_shortcut_bank_name())}
      />
      <SettingRow icon="layers" label={m.automation_open()} onPress={openShortcuts} />
    </Group>
  );
}

function LinkedCards({ ledger }: { ledger: Ledger }) {
  const links = useSelector(cardLinksAtom);
  const [editing, setEditing] = useState<CardLink | null>(null);
  if (links.length === 0) {
    return null;
  }
  const options = accountOptions(ledger, editing?.account ?? "", m.tx_unknown_account(), false, []);
  const open = (link: CardLink) =>
    Alert.alert(link.label, shownTitle(link.account, ledger) ?? m.tx_unknown_account(), [
      { text: m.automation_card_change(), onPress: () => setEditing(link) },
      {
        text: m.automation_card_forget(),
        style: "destructive",
        onPress: () => removeCardLink(link.key),
      },
      { text: m.cancel(), style: "cancel" },
    ]);

  return (
    <>
      <Group
        title={m.automation_linked_cards()}
        note={m.automation_cards_note()}
        inset={SETTING_INSET}
      >
        {links.map((link) => {
          const account = ledger.accountsById.get(link.account);
          return (
            <PressRow
              key={link.key}
              accessibilityLabel={`${link.label}: ${shownTitle(link.account, ledger) ?? m.tx_unknown_account()}`}
              onPress={() => open(link)}
              style={{ minHeight: 50 }}
            >
              <AccountGlyph account={account} size={28} />
              <AppText numberOfLines={1} style={{ flex: 1 }}>
                {link.label}
              </AppText>
              <AppText tone="muted" numberOfLines={1} style={{ maxWidth: "40%" }}>
                {shownTitle(link.account, ledger) ?? m.tx_unknown_account()}
              </AppText>
              <Chevron />
            </PressRow>
          );
        })}
      </Group>
      <AccountPicker
        open={editing !== null}
        title={editing?.label ?? m.automation_pick_account()}
        options={options}
        value={editing?.account ?? ""}
        ledger={ledger}
        onChange={(accountId) => {
          if (editing) {
            saveCardLink(editing.label, canonicalAccountId(accountId, ledger));
          }
        }}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

/** Shows active payment cards AqMoney matches automatically by digits, name and bank. */
function AutoCards({ ledger }: { ledger: Ledger }) {
  const theme = useTheme();
  const cards = eligibleCardAccounts(ledger);
  if (cards.length === 0) {
    return (
      <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
        {`${m.automation_privacy()}\n\n${m.automation_note()}`}
      </AppText>
    );
  }
  return (
    <Group
      title={m.automation_cards()}
      note={`${m.automation_privacy()}\n\n${m.automation_note()}`}
      inset={SETTING_INSET}
    >
      {cards.map((account) => {
        const digits = [
          ...new Set(
            sidesOf(account, ledger.joined)
              .flatMap((side) => side.syncID ?? [])
              .map((id) => id.replaceAll(/\D/g, "").slice(-4))
              .filter((d) => d.length === 4),
          ),
        ];
        const subtitle = digits.map((d) => `•••• ${d}`).join(" · ");
        return (
          <View
            key={account.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              minHeight: 50,
              paddingVertical: 8,
              paddingHorizontal: GUTTER,
            }}
          >
            <AccountGlyph account={account} size={28} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText numberOfLines={1}>{account.title}</AppText>
              {subtitle !== "" && (
                <AppText size="label" tone="muted" numberOfLines={1}>
                  {subtitle}
                </AppText>
              )}
            </View>
            <Icon name="checkmark-circle" size={18} color={theme.income} />
          </View>
        );
      })}
    </Group>
  );
}

function Review({ ledger }: { ledger: Ledger }) {
  const locale = useLocale();
  const router = useRouter();
  const theme = useTheme();
  const waiting = useReview(ledger);
  const { history = [] } = useVerdicts(ledger);
  const { mutateAsync: save } = useSaveTransaction();
  const { mutateAsync: remove } = useDeleteTransaction();
  const [linking, setLinking] = useState<{
    readonly paymentId: string;
    readonly card: string;
  } | null>(null);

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
    if (verdict.type === "check") {
      switch (verdict.reason) {
        case "account":
          return verdict.payment.card
            ? m.automation_unknown_card({ card: verdict.payment.card })
            : m.automation_unknown_account();
        case "refund":
          return m.automation_refund();
        case "transfer":
          return m.automation_transfer();
        case "currency":
          return m.automation_currency();
        case "amount":
          return m.automation_unknown();
      }
    }
    return m.automation_unknown();
  };

  const open = (verdict: Verdict) => {
    const { payment } = verdict;
    const settle = () => markPayment(payment.id, "settled");
    const kept = verdict.type === "duplicate" ? verdict.match?.id : undefined;
    const drop = () => markPayment(payment.id, "settled", kept);
    const discard = { text: m.automation_skip(), style: "destructive", onPress: drop } as const;
    const cancel = { text: m.cancel(), style: "cancel" } as const;
    const title = payment.merchant || payment.card || m.automation_check();

    if (verdict.type === "check" && verdict.reason === "account") {
      const check = () =>
        router.push({
          pathname: "/transaction/[id]",
          params: { id: "new", payment: payment.id },
        });
      return Alert.alert(title, why(verdict), [
        {
          text: m.automation_pick_account(),
          onPress: () => setLinking({ paymentId: payment.id, card: payment.card }),
        },
        { text: m.automation_check(), onPress: check },
        discard,
        cancel,
      ]);
    }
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
      const amount = paymentAmount(payment, ledger, verdict.account);
      const transaction =
        amount && paymentTransaction(payment, amount, history, ledger, verdict.account);
      if (transaction) {
        undoneIfRefused(
          save(transaction).then(() => markPayment(payment.id, "settled", null, verdict.account)),
          m.editor_save_failed(),
        );
      }
    };
    Alert.alert(title, why(verdict), [
      { text: m.automation_import(), onPress: add },
      discard,
      cancel,
    ]);
  };

  const options = accountOptions(ledger, "", m.tx_unknown_account(), false, []);

  return (
    <>
      <Group title={m.automation_review()} inset={SETTING_INSET}>
        {waiting.map((verdict) => {
          const { payment } = verdict;
          const accountId = verdict.type === "same" ? null : verdict.account;
          const account = accountId ? ledger.accountsById.get(accountId) : undefined;
          const amount = paymentAmount(payment, ledger, accountId);
          const label =
            payment.merchant || formatShortDate(payment.date, locale, dateOf(payment.date));
          const detail = why(verdict);
          return (
            <PressRow
              key={payment.id}
              accessibilityLabel={`${label}, ${detail}`}
              onPress={() => open(verdict)}
              style={{ minHeight: 54 }}
            >
              {account ? (
                <AccountGlyph account={account} size={28} />
              ) : (
                <View style={{ width: 28, alignItems: "center" }}>
                  <Icon name="card" size={21} color={theme.text} />
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <AppText numberOfLines={1}>{label}</AppText>
                <AppText size="label" tone="muted" numberOfLines={1}>
                  {detail}
                </AppText>
              </View>
              {amount && (
                <Amount
                  value={amount}
                  currency={ledger.currencyOf(amount.instrument)}
                  size="body"
                  tone="muted"
                />
              )}
              <Chevron />
            </PressRow>
          );
        })}
      </Group>
      <AccountPicker
        open={linking !== null}
        title={linking?.card || m.automation_pick_account()}
        options={options}
        value=""
        ledger={ledger}
        onChange={(accountId) => {
          if (!linking) {
            return;
          }
          const canonical = canonicalAccountId(accountId, ledger);
          if (linking.card) {
            // Remembering the card link lets Recorder match and record this and future payments automatically.
            saveCardLink(linking.card, canonical);
          } else {
            markPayment(linking.paymentId, "new", null, accountId);
          }
        }}
        onClose={() => setLinking(null)}
      />
    </>
  );
}
