import { createAtom } from "@tanstack/react-store";
import { requireOptionalNativeModule } from "expo";
import { AppState } from "react-native";

import { db } from "#/platform/database.ts";

import { paymentPayload, paymentState } from "./payments.ts";
import type { Payment, PaymentState } from "./payments.ts";

// The two tables the app shares with Shortcuts (shortcuts/PaymentsModule.swift): the accounts it may add payments to,
// and the payments it added.

/** How long a payment is kept to be compared with what the bank brings. */
const KEEP_S = 14 * 24 * 60 * 60;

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
      const read = paymentPayload.safeParse(JSON.parse(payload));
      return read.success
        ? [{ ...read.data, id, account, state: paymentState.parse(state), standsFor }]
        : [];
    });
}

const readAccounts = () =>
  db().getAllSync<{ id: string; label: string }>("SELECT id, label FROM shortcut_accounts");

export const paymentsAtom = createAtom<ReadonlyArray<Payment>>([]);
/** Payments the server would not take, until the next launch tries again. */
export const refusedAtom = createAtom<ReadonlySet<string>>(new Set<string>());
export const shortcutAccountsAtom = createAtom<ReadonlyArray<{ id: string; label: string }>>([]);

function refresh() {
  paymentsAtom.set(readPayments());
  shortcutAccountsAtom.set(readAccounts());
}

/** Reads what came in now, whenever Shortcuts adds one, and when the app is back in front. */
export function watchPayments() {
  db().runSync(
    "DELETE FROM shortcut_payments WHERE state <> 'new' AND json_extract(payload, '$.created') < ?",
    Math.floor(Date.now() / 1000) - KEEP_S,
  );
  refresh();
  const received = requireOptionalNativeModule<{
    addListener(event: "received", heard: () => void): { remove(): void };
  }>("AqMoneyPayments")?.addListener("received", refresh);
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
  };
}

/** `standsFor`: the transaction kept in its place, which no other payment is compared with then. */
export function markPayment(id: string, state: PaymentState, standsFor: string | null = null) {
  db().runSync(
    "UPDATE shortcut_payments SET state = ?, stands_for = ? WHERE id = ?",
    state,
    standsFor,
    id,
  );
  refresh();
}

export function allowAccount(id: string, label: string) {
  db().runSync("INSERT OR REPLACE INTO shortcut_accounts (id, label) VALUES (?, ?)", id, label);
  refresh();
}

/** Turned off: no more payments come in, and those that did stay. */
export function denyAccount(id: string) {
  db().runSync("DELETE FROM shortcut_accounts WHERE id = ?", id);
  refresh();
}

/** The account is gone, and its transactions with it, or somebody else signed in. */
export function forgetAccount(id: string) {
  db().runSync("DELETE FROM shortcut_payments WHERE account = ?", id);
  denyAccount(id);
}
