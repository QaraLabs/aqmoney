// An AqMoney account as the sync engine's source. Its rules run here, on this device, and its server gets sealed entries,
// so this speaks to the engine in this page and not to a server: it answers with ZenMoney's protocol, and its cursor
// counts what this opening of the account took in.
import type { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { fromBase64 } from "@aqmoney/engine/vault/primitives.ts";

import { InvalidResponseError, ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { readReceipt, ReceiptUnavailableError } from "#/shared/api/zenmoney/receipts.ts";
import type { Snapshot } from "#/shared/api/zenmoney/replica.ts";
import { diffResponseSchema } from "#/shared/api/zenmoney/schema.ts";
import type { DiffPayload, DiffResponse } from "#/shared/api/zenmoney/schema.ts";
import { clockOf } from "#/shared/api/zenmoney/source.ts";
import type { DataSource } from "#/shared/api/zenmoney/source.ts";
import type { LocalData, ServerLink, SignIn } from "#/shared/api/zenmoney/storage.ts";

import { keyText } from "#/connect/account-key.ts";

import { AqMoneyError, importSchema, refusalOf, refusals, setupApi } from "./account.ts";
import type { SetupApi } from "./account.ts";

const engine = () => import("./engine.ts");

/** The engine, and the server of `signIn` as it speaks to it. */
export async function openApi({ server, token }: Required<SignIn>) {
  const loaded = await engine();
  return { ...loaded, api: new loaded.Api(server, fromBase64(token)) };
}

/**
 * A refusal as the replica tells failures apart. Only the account's own rules may drop a save: its server cannot read it,
 * so whatever that answers says nothing about it, and the save waits.
 */
function statusOf({ code }: AqMoneyError): number {
  switch (code) {
    case "invalid_change":
      return 400;
    case "unauthorized":
      return 401;
    case "too_many_requests":
      return 429;
    default:
      return 503;
  }
}

/** A pull or a push, with its refusals as the replica knows them. */
async function answered<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const refusal = refusalOf(error);
    throw refusal
      ? new ZenMoneyError(statusOf(refusal), {
          error: { code: refusal.code, message: refusal.detail ?? refusal.code },
        })
      : error;
  }
}

function readAnswer(answer: unknown): DiffResponse {
  const parsed = diffResponseSchema.safeParse(answer);
  if (!parsed.success) {
    throw new InvalidResponseError(parsed.error.issues.map(({ path }) => path.join(".")));
  }
  return parsed.data;
}

const ask = async (on: OpenAccount, since: number, changes: DiffPayload = {}) =>
  readAnswer(
    await on.diff({
      ...changes,
      currentClientTimestamp: clockOf(changes),
      serverTimestamp: since,
    }),
  );

export interface AccountSource extends DataSource {
  /** What this device has, read without the network where it can be, with the saves that wait. */
  cached: () => Promise<Snapshot>;
}

/**
 * The account of `signIn`: what `data` keeps of it, or else the server's. `opened` is one that was just made or moved.
 */
export function accountSource(
  { server, token }: Required<SignIn>,
  { data, opened }: { data?: LocalData; opened?: OpenAccount } = {},
): AccountSource {
  let account = opened;
  let opening: Promise<OpenAccount> | undefined;
  let waiting: Snapshot["outbox"];

  const start = async () => {
    const { api, OpenAccount: Engine, toKept } = await openApi({ server, token });
    const stored = await data?.readAccount();
    waiting = stored?.outbox;
    const kept = stored && toKept(stored);
    if (kept) {
      try {
        return await Engine.reopen(api, kept);
      } catch {
        // damaged on this device; the server has all of it
      }
    }
    return Engine.signIn(api);
  };
  const open = async (): Promise<OpenAccount> => {
    if (account) {
      return account;
    }
    opening ??= start();
    try {
      account = await opening;
      return account;
    } catch (error) {
      // no network, say: the next one who asks tries again
      opening = undefined;
      throw error;
    }
  };
  /** What the account does beside syncing. */
  const doing = <T>(work: (on: OpenAccount) => Promise<T>): Promise<T> =>
    refusals(async () => work(await open()));

  return {
    inclusive: true,
    pull: (since) =>
      answered(async () => {
        const on = await open();
        await on.refresh();
        // another device may do it first, and the next pull asks again
        await on.compact().catch(() => {});
        return ask(on, since);
      }),
    push: (changes, since) => answered(async () => ask(await open(), since, changes)),
    cached: () =>
      answered(async () => {
        try {
          const answer = await ask(await open(), 0);
          return { cursor: answer.serverTimestamp, collections: answer, outbox: waiting };
        } catch (error) {
          // what waits here is not lost with a copy that cannot be read, and no network to bring another
          if (!waiting?.length) {
            throw error;
          }
          return { cursor: 0, collections: {}, outbox: waiting };
        }
      }),
    unkept: () => {
      const news = account?.unstored();
      return news !== undefined && Boolean(news.place ?? news.shared ?? news.entries.length);
    },
    keep: async (into, { outbox }) => {
      const [on, { fromEntry, fromPlace }] = [await open(), await engine()];
      const news = on.unstored();
      await into.writeAccount(
        {
          place: news.place && fromPlace(news.place),
          shared: news.shared,
          entries: news.entries.map((entry) => ({
            seq: entry.seq,
            copy: entry.copy,
            bytes: fromEntry(entry),
          })),
        },
        outbox,
      );
      on.stored(news);
    },
    close: () => void account?.close(),
    receipt: async (code) => {
      try {
        return await doing((on) => on.api.receipt(code, readReceipt));
      } catch (error) {
        const unknown = error instanceof AqMoneyError && error.code === "not_found";
        throw new ReceiptUnavailableError(unknown ? "not-found" : "failed");
      }
    },
    syncZenMoney: (zenmoneyToken, dryRun) => doing((on) => on.syncZenMoney(zenmoneyToken, dryRun)),
    importZenMoney: (zenmoneyToken) =>
      doing(async (on) => importSchema.parse(await on.importZenMoney(zenmoneyToken))),
    restoreBackup: (file) => doing(async (on) => importSchema.parse(await on.restoreBackup(file))),
    setup: setupApi(async () => (await open()).api),
    people: {
      list: () => doing(async (on) => ({ user: on.member, people: await on.people() })),
      invite: (name) => doing(async (on) => keyText(await on.invite(name), server)),
      inviteAgain: (id) => doing(async (on) => keyText(await on.inviteAgain(id), server)),
      remove: (id, accounts) => doing((on) => on.removePerson(id, accounts)),
    },
    account: {
      who: () =>
        doing(async ({ invited, member, vaultId }) => ({ invited, member, vault: vaultId })),
      replaceKey: (key) => doing(async (on) => void (await on.replaceKey(key))),
      remove: () => doing((on) => on.remove()),
    },
  };
}

/** What a ZenMoney session keeps on an AqMoney server: an account there with nothing in it but this. */
export function linkedSetup({ key, server }: ServerLink): SetupApi {
  return setupApi(async () => (await openApi({ server, token: key })).api);
}
