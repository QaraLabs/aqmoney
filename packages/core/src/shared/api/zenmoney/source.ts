// The only seam between the sync engine and where the data comes from: ZenMoney or an AqMoney server, called directly
// from the browser, or the in-memory demo.
import { fromUnits, toUnits } from "#/lib/money.ts";
import { platform } from "#/platform.ts";
import { importBackup, membersApi, setupApi, syncZenMoney } from "#/shared/api/aqmoney/account.ts";
import type {
  ImportSummary,
  MembersApi,
  SetupApi,
  ZenMoneySyncReport,
} from "#/shared/api/aqmoney/account.ts";
import { authorizedFetch, revokeSignIn } from "#/shared/api/aqmoney/oauth.ts";
import type { Tokens } from "#/shared/api/aqmoney/oauth.ts";

import { createDiffClient } from "./client.ts";
import type { DiffClient, DiffClientOptions } from "./client.ts";
import { demoReceipt, fetchReceipt } from "./receipts.ts";
import type { ReceiptDetails } from "./receipts.ts";
import type { Account, DiffPayload, DiffResponse, Transaction } from "./schema.ts";
import type { AqMoneySignIn, ServerLink, SignIn, SignInStore } from "./storage.ts";

/** A ZenMoney session's connection to an AqMoney server, for what syncs between devices. */
export interface LinkedServer {
  api: SetupApi;
  revoke: () => Promise<void>;
}

export function linkedServer(
  link: ServerLink,
  store: { read(): Promise<ServerLink | null>; write(link: ServerLink): Promise<void> },
): LinkedServer {
  const { server } = link;
  const { clientId } = platform.oauthClient();
  const signed = authorizedFetch(server, clientId, link, {
    read: async () => (await store.read()) ?? undefined,
    write: (tokens) => store.write({ server, ...tokens }),
  });
  return {
    api: setupApi(server, { fetch: signed }),
    revoke: async () => {
      revokeSignIn(server, clientId, (await store.read())?.refreshToken ?? link.refreshToken);
    },
  };
}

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
}

export interface DataSource extends SyncSource {
  /** An AqMoney server only: ends the stored sign-in there. Call it before the stored one is deleted. */
  revoke?: () => Promise<void>;
  /** The items of a receipt by its QR text. Rejects with ReceiptUnavailableError. */
  receipt: (code: string) => Promise<ReceiptDetails>;
  /** An AqMoney server only: syncs both ways with the ZenMoney account it was copied from. */
  syncZenMoney?: (zenmoneyToken: string, dryRun: boolean) => Promise<ZenMoneySyncReport>;
  /** An AqMoney server only: writes a backup file into this account, which must be new. */
  restoreBackup?: (file: unknown) => Promise<ImportSummary>;
  /** An AqMoney server only: the people who share this account. */
  members?: MembersApi;
  /** An AqMoney server only: what the reader keeps there for their other devices. */
  setup?: SetupApi;
}

const now = () => Math.floor(Date.now() / 1000);

function diffSource(client: DiffClient): SyncSource {
  return {
    pull: (serverTimestamp) => client.diff({ currentClientTimestamp: now(), serverTimestamp }),
    push: (changes, serverTimestamp) => {
      // the API wants currentClientTimestamp >= every `changed` sent; the engine may stamp past now (see replica save)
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
      return client.diff({ ...changes, currentClientTimestamp: clock, serverTimestamp });
    },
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

const tokensOf = ({ token, aqmoney }: SignIn): Tokens | undefined =>
  aqmoney && {
    accessToken: token,
    refreshToken: aqmoney.refreshToken,
    expiresAt: aqmoney.expiresAt,
  };

/**
 * An AqMoney server: ZenMoney's protocol at the server's address, with its own tokens, refreshed as they run out and
 * written back through `store`. Receipts come from the server's own /parse_qr_code/, not through the app's worker.
 */
export function aqmoneySource(
  token: string,
  aqmoney: AqMoneySignIn,
  store: SignInStore,
  options: Pick<DiffClientOptions, "fetch"> & { clientId?: string } = {},
): DataSource {
  const { server } = aqmoney;
  const clientId = options.clientId ?? platform.oauthClient().clientId;
  const signed = authorizedFetch(
    server,
    clientId,
    { accessToken: token, refreshToken: aqmoney.refreshToken, expiresAt: aqmoney.expiresAt },
    {
      read: async () => {
        const stored = await store.read();
        return stored && tokensOf(stored);
      },
      write: (tokens) =>
        store.write({
          token: tokens.accessToken,
          aqmoney: { server, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt },
        }),
    },
    { fetch: options.fetch },
  );
  const client = createDiffClient({ baseUrl: server, fetch: signed });
  return {
    ...diffSource(client),
    inclusive: true,
    revoke: async () => {
      const stored = await store.read();
      const refreshToken = stored?.aqmoney?.refreshToken ?? aqmoney.refreshToken;
      revokeSignIn(server, clientId, refreshToken, options.fetch);
    },
    receipt: (code) => fetchReceipt(null, code, { url: `${server}/parse_qr_code/`, fetch: signed }),
    syncZenMoney: (zenmoneyToken, dryRun) =>
      syncZenMoney(server, zenmoneyToken, dryRun, { fetch: signed }),
    restoreBackup: (file) => importBackup(server, file, { fetch: signed }),
    members: membersApi(server, { fetch: signed }),
    setup: setupApi(server, { fetch: signed }),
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
