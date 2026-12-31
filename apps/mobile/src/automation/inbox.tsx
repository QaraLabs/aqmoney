import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { View } from "react-native";

import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSaveTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Icon } from "#/components/icon.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { showUndone } from "#/components/toast.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { ownOpenAccounts } from "./match.ts";
import { paymentTransaction } from "./payments.ts";
import {
  automationEnabledAtom,
  cardLinksAtom,
  forgetAccount,
  markPayment,
  paymentsAtom,
  refusedAtom,
  removeCardLink,
  syncShortcutAccounts,
  watchPayments,
} from "./store.ts";
import { useReview, useVerdicts } from "./use-payments.ts";

/** Records what Shortcuts handed over, for as long as somebody is signed in. The demo has no part in it. */
export function PaymentInbox() {
  const open = useSession();
  const { ledger } = useLedger();
  const real = open === "ready" || open === "expired";
  useEffect(() => (real ? watchPayments() : undefined), [real]);
  return real && ledger ? <Recorder ledger={ledger} /> : null;
}

function Recorder({ ledger }: { ledger: Ledger }) {
  const { verdicts, history } = useVerdicts(ledger);
  const { mutateAsync: save } = useSaveTransaction();
  const enabled = useSelector(automationEnabledAtom);
  const links = useSelector(cardLinksAtom);
  const payments = useSelector(paymentsAtom);
  const saving = useRef(new Set<string>());

  useEffect(() => {
    if (enabled) {
      syncShortcutAccounts(ownOpenAccounts(ledger).map(({ id, title }) => ({ id, label: title })));
    }
    for (const { key, account } of links) {
      if (!ledger.accountsById.has(account)) {
        removeCardLink(key);
      }
    }
    for (const { account } of payments) {
      if (account && !ledger.accountsById.has(account)) {
        forgetAccount(account);
      }
    }
  }, [enabled, links, payments, ledger]);

  useEffect(() => {
    for (const verdict of verdicts) {
      const { id } = verdict.payment;
      if (verdict.type === "same") {
        markPayment(id, "settled");
      }
      if (verdict.type !== "record" || saving.current.has(id)) {
        continue;
      }
      const transaction = paymentTransaction(
        verdict.payment,
        verdict.amount,
        history ?? [],
        ledger,
        verdict.account,
      );
      if (transaction) {
        // a refused one stays here until the next launch, and among the ones to review
        saving.current.add(id);
        save(transaction).then(
          () => markPayment(id, "recorded", null, verdict.account),
          () => {
            refusedAtom.set((prev) => new Set(prev).add(id));
            showUndone(m.automation_failed());
          },
        );
      }
    }
  }, [verdicts, history, ledger, save]);
  return null;
}

/** Over the lists while payments wait for the reader. */
export function PaymentsBanner() {
  const { ledger } = useLedger();
  return ledger ? <Waiting ledger={ledger} /> : null;
}

function Waiting({ ledger }: { ledger: Ledger }) {
  useLocale();
  const router = useRouter();
  const theme = useTheme();
  const { length } = useReview(ledger);
  if (length === 0) {
    return null;
  }
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 40,
        paddingLeft: GUTTER,
        paddingRight: 4,
      }}
    >
      <Icon name="card" size={16} color={theme.caution} />
      <AppText size="label" style={{ flex: 1 }}>
        {`${m.automation_review()}: ${length}`}
      </AppText>
      <Button
        small
        variant="quiet"
        onPress={() => router.push("/settings/automation", { withAnchor: true })}
      >
        {m.automation_check_short()}
      </Button>
    </View>
  );
}
