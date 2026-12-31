import { createAtom } from "@tanstack/react-store";
import { requireOptionalNativeModule } from "expo";
import { AppState } from "react-native";

import { db } from "#/platform/database.ts";

import { cardKey } from "./match.ts";
import { paymentPayload, paymentState } from "./payments.ts";
import type { Payment, PaymentState } from "./payments.ts";

// The tables the app shares with Shortcuts (shortcuts/PaymentsModule.swift): whether automation is on,
// the accounts Shortcuts may choose from explicitly, remembered card→account bindings, and queued payments.

/** How long a payment is kept to be compared with what the bank brings. */
const KEEP_S = 14 * 24 * 60 * 60;
const ENABLED_KEY = "automation-enabled";

export interface CardLink {
  readonly key: string;
  readonly label: string;
  readonly account: string;
}

interface NativePaymentsModule {
  addListener(event: "received", heard: () => void): { remove(): void };
  installShortcut(kind: "wallet" | "bank", displayName: string): Promise<boolean>;
}

const nativeModule = () => requireOptionalNativeModule<NativePaymentsModule>("AqMoneyPayments");

function readPayments(): ReadonlyArray<Payment> {
  return db()
    .getAllSync<{
      id: string;
      account: string;
      payload: string;
      state: string;
      stands_for: string | null;
    }>("SELECT id, account, payload, state, stands_for FROM shortcut_payments")
    .flatMap(({ id, account, payload, state, stands_for: standsFor }) => {
      // one that cannot be read must not keep the app from opening
      let raw: unknown;
      try {
        raw = JSON.parse(payload);
      } catch {
        return [];
      }
      const read = paymentPayload.safeParse(raw);
      return read.success
        ? [
            {
              ...read.data,
              card: read.data.card ?? "",
              cardDigits: read.data.cardDigits ?? "",
              id,
              account,
              state: paymentState.parse(state),
              standsFor,
            },
          ]
        : [];
    });
}

const readAccounts = () =>
  db().getAllSync<{ id: string; label: string }>("SELECT id, label FROM shortcut_accounts");

const readCardLinks = (): ReadonlyArray<CardLink> =>
  db().getAllSync<CardLink>(
    "SELECT card_key AS key, label, account FROM shortcut_cards ORDER BY label",
  );

function readEnabled(): boolean {
  const row = db().getFirstSync<{ value: string }>(
    "SELECT value FROM settings WHERE key = ?",
    ENABLED_KEY,
  );
  if (row) {
    return row.value === "1";
  }
  // Smooth upgrade from per-account switches: enabled if any account was already turned on.
  return readAccounts().length > 0;
}

export const paymentsAtom = createAtom<ReadonlyArray<Payment>>([]);
/** Payments the server would not take, until the next launch tries again. */
export const refusedAtom = createAtom<ReadonlySet<string>>(new Set<string>());
export const shortcutAccountsAtom = createAtom<ReadonlyArray<{ id: string; label: string }>>([]);
export const cardLinksAtom = createAtom<ReadonlyArray<CardLink>>([]);
export const automationEnabledAtom = createAtom<boolean>(false);

function refresh() {
  paymentsAtom.set(readPayments());
  shortcutAccountsAtom.set(readAccounts());
  cardLinksAtom.set(readCardLinks());
  automationEnabledAtom.set(readEnabled());
}

/** Reads what came in now, whenever Shortcuts adds one, and when the app is back in front. */
export function watchPayments() {
  db().runSync(
    "DELETE FROM shortcut_payments WHERE state <> 'new' AND json_extract(payload, '$.created') < ?",
    Math.floor(Date.now() / 1000) - KEEP_S,
  );
  refresh();
  const received = nativeModule()?.addListener("received", refresh);
  const shown = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      refresh();
    }
  });
  return () => {
    received?.remove();
    shown.remove();
    // signed out: nothing of this account may show in the demo or the next one
    paymentsAtom.set([]);
    shortcutAccountsAtom.set([]);
    cardLinksAtom.set([]);
    automationEnabledAtom.set(false);
  };
}

/** `standsFor`: the transaction kept in its place, which no other payment is compared with then. */
export function markPayment(
  id: string,
  state: PaymentState,
  standsFor: string | null = null,
  account?: string,
) {
  if (account !== undefined) {
    db().runSync(
      "UPDATE shortcut_payments SET state = ?, stands_for = ?, account = ? WHERE id = ?",
      state,
      standsFor,
      account,
      id,
    );
  } else {
    db().runSync(
      "UPDATE shortcut_payments SET state = ?, stands_for = ? WHERE id = ?",
      state,
      standsFor,
      id,
    );
  }
  refresh();
}

export function setAutomationEnabled(
  enabled: boolean,
  accounts?: ReadonlyArray<{ readonly id: string; readonly label: string }>,
) {
  db().withTransactionSync(() => {
    db().runSync(
      "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
      ENABLED_KEY,
      enabled ? "1" : "0",
    );
    if (!enabled) {
      db().runSync("DELETE FROM shortcut_accounts");
    } else if (accounts) {
      db().runSync("DELETE FROM shortcut_accounts");
      for (const { id, label } of accounts) {
        db().runSync(
          "INSERT OR REPLACE INTO shortcut_accounts (id, label) VALUES (?, ?)",
          id,
          label,
        );
      }
    }
  });
  refresh();
}

export function syncShortcutAccounts(
  accounts: ReadonlyArray<{ readonly id: string; readonly label: string }>,
) {
  const current = shortcutAccountsAtom.get();
  if (
    current.length === accounts.length &&
    current.every(
      (item, index) => item.id === accounts[index]?.id && item.label === accounts[index]?.label,
    )
  ) {
    return;
  }
  db().withTransactionSync(() => {
    db().runSync("DELETE FROM shortcut_accounts");
    for (const { id, label } of accounts) {
      db().runSync("INSERT OR REPLACE INTO shortcut_accounts (id, label) VALUES (?, ?)", id, label);
    }
  });
  refresh();
}

export function saveCardLink(label: string, account: string) {
  const key = cardKey(label);
  if (!key) {
    return;
  }
  db().runSync(
    "INSERT OR REPLACE INTO shortcut_cards (card_key, label, account) VALUES (?, ?, ?)",
    key,
    label.trim(),
    account,
  );
  refresh();
}

export function removeCardLink(key: string) {
  db().runSync("DELETE FROM shortcut_cards WHERE card_key = ?", key);
  refresh();
}

/** The account is gone, and its transactions with it, or somebody else signed in. */
export function forgetAccount(id: string) {
  db().withTransactionSync(() => {
    db().runSync("DELETE FROM shortcut_payments WHERE account = ?", id);
    db().runSync("DELETE FROM shortcut_accounts WHERE id = ?", id);
    db().runSync("DELETE FROM shortcut_cards WHERE account = ?", id);
  });
  refresh();
}

/** Opens a bundled signed iOS 27 `.shortcut` file for installation in Shortcuts. */
export async function installShortcut(
  kind: "wallet" | "bank",
  displayName: string,
): Promise<boolean> {
  const mod = nativeModule();
  if (!mod) {
    return false;
  }
  return mod.installShortcut(kind, displayName);
}
