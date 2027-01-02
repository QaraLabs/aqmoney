// The only seam between the sync engine and where the data comes from: ZenMoney, called directly from the browser, an
// AqMoney account, whose rules run on this device (aqmoney/source.ts), or the in-memory demo.
import { fromUnits, toUnits } from "#/lib/money.ts";
import type { BackupPreview } from "#/lib/backup-file.ts";
import { platform } from "#/platform.ts";
import type {
  ImportSummary,
  PeopleApi,
  SetupApi,
  ZenMoneySyncReport,
} from "#/shared/api/aqmoney/account.ts";

import { createDiffClient } from "./client.ts";
import type { DiffClient, DiffClientOptions } from "./client.ts";
import { demoReceipt, fetchReceipt } from "./receipts.ts";
import type { ReceiptDetails } from "./receipts.ts";
import type { Snapshot } from "./replica.ts";
import type { Account, DiffPayload, DiffResponse, Transaction } from "./schema.ts";
import type { LocalData } from "./storage.ts";

/** What the sync engine needs. */
export interface SyncSource {
  /** Everything changed after `serverTimestamp` (0 = full sync). */
  pull: (serverTimestamp: number) => Promise<DiffResponse>;
  /** Sends whole changed objects; answers like `pull` from the same cursor. */
  push: (changes: DiffPayload, serverTimestamp: number) => Promise<DiffResponse>;
  /** Answers from this device's memory (the demo), so being offline does not stop it. */
  local?: boolean;
  /**
   * The server's cursor boundary is strictly inclusive (`>=`) within a serialized transaction, so
   * incremental pulls send `cursor` without rewinding one second.
   */
  inclusive?: boolean;
  /** Something came in that is stored in a form of the source's own (`DataSource.keep`), and is not yet. */
  unkept?: () => boolean;
}

/** An AqMoney account has all of it, ZenMoney and the demo what is not optional. */
export interface DataSource extends SyncSource {
  /** The items of a receipt by its QR text. Rejects with ReceiptUnavailableError. */
  receipt: (code: string) => Promise<ReceiptDetails>;
  /** Stores what changed in the source's own form, in place of the replica's rows. */
  keep?: (data: LocalData, changes: Snapshot) => Promise<void>;
  /** Syncs both ways with the ZenMoney account this one was copied from. */
  syncZenMoney?: (zenmoneyToken: string, dryRun: boolean) => Promise<ZenMoneySyncReport>;
  /** Copies a ZenMoney account into this one, which must be new. */
  importZenMoney?: (zenmoneyToken: string) => Promise<ImportSummary>;
  /** Writes a backup file into this account, which must be new. */
  restoreBackup?: (file: BackupPreview["file"]) => Promise<ImportSummary>;
  people?: PeopleApi;
  /** What the reader keeps there for their other devices. */
  setup?: SetupApi;
  account?: {
    /**
     * Which account it is, and who of its people. `invited`: the key is an invitation, which its owner knows, and has to
     * be replaced.
     */
    who: () => Promise<{ vault: string; member: number; invited: boolean }>;
    /** Makes `key` the account key. This source is signed out by it, as every other device. */
    replaceKey: (key: Uint8Array<ArrayBuffer>) => Promise<void>;
    /** Deletes the account from its server: the owner's whole, a member's place in it. */
    remove: () => Promise<void>;
  };
  /** Lets go of what it holds in memory. */
  close?: () => void;
}

export const now = () => Math.floor(Date.now() / 1000);

/**
 * The client's time to send with `changes`: the API wants it no earlier than any `changed` in them, and the sync engine
 * may stamp past now (see the replica's save).
 */
export function clockOf(changes: DiffPayload): number {
  let clock = now();
  for (const [key, rows] of Object.entries(changes)) {
    if (key === "deletion" || !rows) {
      continue;
    }
    for (const row of rows) {
      if (typeof row.changed === "number") {
        clock = Math.max(clock, row.changed);
      }
    }
  }
  return clock;
}

function diffSource(client: DiffClient): SyncSource {
  return {
    pull: (serverTimestamp) => client.diff({ currentClientTimestamp: now(), serverTimestamp }),
    push: (changes, serverTimestamp) =>
      client.diff({ ...changes, currentClientTimestamp: clockOf(changes), serverTimestamp }),
  };
}

export function zenmoneySource(
  token: string,
  options: Omit<DiffClientOptions, "token"> = {},
): DataSource {
  const client = createDiffClient({ ...options, token });
  return {
    ...diffSource(client),
    receipt: (code) => fetchReceipt(token, code, { url: platform.receiptUrl }),
  };
}

/**
 * ZenMoney's balance rule, as the server computes `balance`: startBalance plus incomes minus outcomes of live rows;
 * a loan's or deposit's startBalance is metadata only.
 */
export function accountBalance(
  account: Pick<Account, "id" | "type" | "startBalance">,
  transactions: Iterable<Transaction>,
): number {
  let units =
    account.type === "loan" || account.type === "deposit" ? 0 : toUnits(account.startBalance);
  for (const t of transactions) {
    if (t.deleted) {
      continue;
    }
    if (t.incomeAccount === account.id) {
      units += toUnits(t.income);
    }
    if (t.outcomeAccount === account.id) {
      units -= toUnits(t.outcome);
    }
  }
  return fromUnits(units);
}

/**
 * In-memory source for the demo and tests: the full data on the first pull, and pushes answered as ZenMoney answers
 * them, with the pushed rows plus every account whose server-computed balance they changed. Stores nothing.
 */
export function fixtureSource(data: DiffResponse): DataSource {
  let serverTimestamp = data.serverTimestamp;
  const transactions = new Map((data.transaction ?? []).map((t) => [t.id, t]));
  const accounts = new Map((data.account ?? []).map((a) => [a.id, a]));
  return {
    pull: async (since) => (since === 0 ? structuredClone(data) : { serverTimestamp }),
    push: async (changes) => {
      serverTimestamp++;
      const touched = new Set<string>();
      const pushedAccounts = new Set<string>();
      for (const a of changes.account ?? []) {
        accounts.set(a.id, a);
        pushedAccounts.add(a.id);
      }
      const answered: Array<Transaction> = [];
      for (const t of changes.transaction ?? []) {
        // deletion is final: the server answers the row as it was deleted
        const stored = transactions.get(t.id);
        if (stored?.deleted) {
          answered.push(stored);
          continue;
        }
        answered.push(t);
        // the legs before and after the change both move a balance
        for (const row of [stored, t]) {
          if (row?.incomeAccount) {
            touched.add(row.incomeAccount);
          }
          if (row?.outcomeAccount) {
            touched.add(row.outcomeAccount);
          }
        }
        transactions.set(t.id, t);
      }
      const rebalanced: Array<Account> = [];
      for (const id of new Set([...touched, ...pushedAccounts])) {
        const account = accounts.get(id);
        if (!account) {
          continue;
        }
        const balance = accountBalance(account, transactions.values());
        // like the server, answer only with what changed
        if (balance === account.balance && !pushedAccounts.has(id)) {
          continue;
        }
        const next = { ...account, balance, changed: serverTimestamp };
        accounts.set(id, next);
        rebalanced.push(next);
      }
      const answer = { ...structuredClone(changes), serverTimestamp };
      if (changes.transaction) {
        answer.transaction = structuredClone(answered);
      }
      if (rebalanced.length > 0) {
        answer.account = structuredClone(rebalanced);
      }
      return answer;
    },
    receipt: async (code) => demoReceipt(code),
  };
}

/** The demo. Its dataset is loaded with the demo, so the app's first load never carries it. */
export function demoSource(): DataSource {
  const source = import("./fixture.ts").then(({ demoDiff }) => fixtureSource(demoDiff()));
  return {
    local: true,
    pull: async (serverTimestamp) => (await source).pull(serverTimestamp),
    push: async (changes, serverTimestamp) => (await source).push(changes, serverTimestamp),
    receipt: async (code) => demoReceipt(code),
  };
}
