// The app's session with an AqMoney account: the engine on this side, and a server that keeps what it cannot read.
import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { memoryServer } from "@aqmoney/engine/testing.ts";
import { newAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api } from "@aqmoney/engine/vault/api.ts";
import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { makeKey, readSignIn } from "#/connect/account-key.ts";
import { passkeySignIn } from "#/connect/passkey.ts";
import { projection } from "#/lib/device-preferences.ts";
import { NoSessionError, SessionChangedError, sessionFor } from "#/shared/api/zenmoney/session.ts";
import type { Session, SessionDeps } from "#/shared/api/zenmoney/session.ts";
import { demoSource } from "#/shared/api/zenmoney/source.ts";
import { memoryStorage } from "#/shared/api/zenmoney/storage.ts";
import type { SignIn } from "#/shared/api/zenmoney/storage.ts";
import { DeviceLock } from "#/shared/lock/device-lock.ts";

import { linkedSetup, accountSource } from "./source.ts";

const ruble = 643;
const sessions: Array<Session> = [];
/** What the tabs of one device tell each other goes over. */
const channels = new WeakMap<object, string>();

afterEach(() => {
  for (const session of sessions.splice(0)) {
    session.dispose();
  }
  vi.unstubAllGlobals();
});

const notAsked = async (): Promise<never> => {
  throw new Error("ZenMoney is not asked");
};

/** A device with a server behind it. Two with the same storage are two tabs. */
function device(
  server: ReturnType<typeof memoryServer>,
  storage = memoryStorage(),
  lock?: DeviceLock,
) {
  vi.stubGlobal("fetch", server.fetch);
  const queryClient = new QueryClient();
  const channel = channels.get(storage) ?? crypto.randomUUID();
  channels.set(storage, channel);
  const deps: SessionDeps = {
    lock: lock ?? {
      storage,
      state: async () => "open",
      earlier: async () => undefined,
      confirm: async () => true,
      protect: async () => true,
      unlock: async () => true,
      unlockWithBiometrics: async () => true,
      biometricsState: async () => ({ available: false, on: false }),
      setBiometrics: async () => {},
      changePassword: async () => true,
      unsent: async () => 0,
      lock: () => {},
    },
    source: () => ({ pull: notAsked, push: notAsked, receipt: notAsked }),
    accountSource,
    linkedSetup,
    zenmoney: () => ({ diff: notAsked }),
    demoSource,
    settings: null,
    channel: () => new BroadcastChannel(channel),
    autoSync: null,
    demoFlag: { get: () => false, set: () => {} },
  };
  const session = sessionFor(queryClient, deps);
  sessions.push(session);
  return {
    session,
    storage,
    state: () => queryClient.getQueryData(session.stateQuery.queryKey),
    open: () => queryClient.fetchQuery(session.stateQuery),
    rows: <K extends "account" | "transaction" | "tag" | "user">(name: K) =>
      session.collectionsAtom.get()?.[name].toArray ?? [],
  };
}

const signInOf = (server: ReturnType<typeof memoryServer>): Required<SignIn> =>
  makeKey(server.url).signIn;

const wrongKey = { name: "AqMoneyError", code: "unauthorized" };

const newPasskey = () => ({
  secret: randomBytes(32),
  about: { credential: "id", device: "Mac", made: "2027-01-02" },
});

async function newAccount(server = memoryServer()) {
  const mac = device(server);
  const { signIn } = await mac.session.makeAccount(server.url);
  await mac.session.startAccount(signIn, { currency: ruble, language: "en" });
  return { mac, server, signIn };
}

const now = () => Math.floor(Date.now() / 1000);

/** Spends `outcome` from the debt account every new account has. */
async function spend(on: ReturnType<typeof device>, outcome: number) {
  const account = on.rows("account")[0];
  const user = on.rows("user")[0];
  if (!account || !user) {
    throw new Error("a new account has an account and a user");
  }
  const id = crypto.randomUUID();
  const cash = { ...account, id, type: "cash", title: `Wallet ${outcome}`, startBalance: 0 };
  await on.session.replica().save({ account: [cash] });
  await on.session.replica().save({
    transaction: [
      {
        id: crypto.randomUUID(),
        user: user.id,
        changed: now(),
        created: now(),
        deleted: false,
        hold: null,
        incomeInstrument: ruble,
        incomeAccount: id,
        income: 0,
        incomeBankID: null,
        outcomeInstrument: ruble,
        outcomeAccount: id,
        outcome,
        outcomeBankID: null,
        tag: null,
        merchant: null,
        payee: "Shop",
        originalPayee: null,
        comment: null,
        date: "2027-01-02",
        mcc: null,
        reminderMarker: null,
        opIncome: null,
        opIncomeInstrument: null,
        opOutcome: null,
        opOutcomeInstrument: null,
        latitude: null,
        longitude: null,
        qrCode: null,
      },
    ],
  });
  return id;
}

const spent = (on: ReturnType<typeof device>) =>
  on
    .rows("transaction")
    .map(({ outcome }) => outcome)
    .sort((a, b) => a - b);

describe("an AqMoney account", () => {
  it("is made, and opens on another device with its key alone", async () => {
    const { mac, server, signIn } = await newAccount();
    expect(mac.state()).toBe("ready");
    expect(mac.session.backendAtom.get()).toBe("aqmoney");
    expect(mac.rows("tag").length).toBeGreaterThan(10);
    const wallet = await spend(mac, 30);
    expect(mac.rows("account").find(({ id }) => id === wallet)?.balance).toBe(-30);
    const key = await mac.session.accountKey();
    expect(readSignIn(key ?? "")).toEqual(signIn);
    expect(await mac.session.token()).toBeNull();

    const phone = device(server);
    await phone.session.openAccount(signIn);
    expect(spent(phone)).toEqual([30]);
    await expect(device(server).session.openAccount(signInOf(server))).rejects.toMatchObject(
      wrongKey,
    );
  });

  it("opens from this device without a network, and sends what was entered later", async () => {
    const { mac, server, signIn } = await newAccount();
    await spend(mac, 30);
    await vi.waitFor(() =>
      expect([...mac.storage.records.keys()].some((key) => key.startsWith("entry:"))).toBe(true),
    );
    // nothing of it is kept as rows
    expect([...mac.storage.records.keys()].some((key) => key.startsWith("collection:"))).toBe(
      false,
    );

    server.state.offline = true;
    const again = device(server, mac.storage);
    expect(await again.open()).toBe("ready");
    await vi.waitFor(() => expect(spent(again)).toEqual([30]));
    await spend(again, 5);
    expect(spent(again)).toEqual([5, 30]);
    expect(again.session.replica().status().queued).toBe(2);

    // the app is closed and opened, still offline
    const third = device(server, mac.storage);
    await third.open();
    await vi.waitFor(() => expect(spent(third)).toEqual([5, 30]));
    server.state.offline = false;
    await third.session.replica().sync();
    expect(third.session.replica().status().queued).toBe(0);
    expect([...mac.storage.records.keys()].filter((key) => key.startsWith("outbox"))).toEqual([]);
    const phone = device(server);
    await phone.session.openAccount(signIn);
    expect(spent(phone)).toEqual([5, 30]);
  });

  it("shows in one tab what another one saved", async () => {
    const { mac, server } = await newAccount();
    const tab = device(server, mac.storage);
    await tab.open();
    await vi.waitFor(() => expect(tab.rows("tag").length).toBeGreaterThan(10));
    await spend(mac, 30);
    await vi.waitFor(() => expect(spent(tab)).toEqual([30]));
    await spend(tab, 7);
    await vi.waitFor(() => expect(spent(mac)).toEqual([7, 30]));
  });

  it("keeps a save that its server did not take, whatever the server says of it", async () => {
    const server = memoryServer();
    let full = false;
    const mac = device({
      ...server,
      fetch: async (input, init) =>
        full &&
        !server.state.offline &&
        init?.method === "POST" &&
        String(input).endsWith("/v1/vault")
          ? Response.json({ error: "account_too_large" }, { status: 413 })
          : server.fetch(input, init),
    });
    const { signIn } = await mac.session.makeAccount(server.url);
    await mac.session.startAccount(signIn, { currency: ruble, language: "en" });
    const [account] = mac.rows("account");
    if (!account) {
      throw new Error("a new account has an account");
    }
    const replica = mac.session.replica();
    const save = () => replica.save({ account: [{ ...account, title: "Debts" }] });
    full = true;
    // the screen that made it still has what was typed, and hears of it
    await expect(save()).rejects.toMatchObject({ status: 503 });
    expect(replica.status()).toMatchObject({ queued: 0, error: { code: "server" } });
    // one that waited already goes on waiting
    server.state.offline = true;
    await save();
    server.state.offline = false;
    await replica.sync();
    expect(replica.status().queued).toBe(1);
    expect(mac.rows("account")[0]?.title).toBe("Debts");
    full = false;
    await replica.sync();
    expect(replica.status()).toMatchObject({ queued: 0, error: null });
    expect(mac.rows("account")[0]?.title).toBe("Debts");
  });

  it("is shared by an invitation, which the one invited replaces with a key of their own", async () => {
    const { mac, server } = await newAccount();
    await spend(mac, 30);
    const given = readSignIn(await mac.session.people().invite("Aigul"));
    if (!given) {
      throw new Error("an invitation is a key");
    }
    const guest = device(server);
    expect(await guest.session.openAccount(given)).toEqual({ next: "join" });
    expect(guest.storage.records.size).toBe(0);
    const own = signInOf(server);
    await guest.session.join(given, own);
    expect(spent(guest)).toEqual([30]);
    expect(readSignIn((await guest.session.accountKey()) ?? "")).toEqual(own);
    await expect(device(server).session.openAccount(given)).rejects.toMatchObject(wrongKey);
    expect((await guest.session.people().list()).people.map(({ name }) => name)).toEqual([
      null,
      "Aigul",
    ]);

    const [, aigul] = (await mac.session.people().list()).people;
    await mac.session.removePerson(aigul?.id ?? 0, "general");
    await guest.session
      .replica()
      .sync()
      .catch(() => {});
    expect(guest.state()).toBe("expired");
  });

  it("gets another key and keeps what this device had of its own", async () => {
    const { mac, server, signIn } = await newAccount();
    await spend(mac, 30);
    projection.set({ living: { units: 100, instrument: ruble }, plans: [] });
    const phone = device(server);
    await phone.session.openAccount(signIn);
    const next = signInOf(server);
    await mac.session.replaceAccountKey(next);
    expect(mac.state()).toBe("ready");
    await vi.waitFor(() => expect(spent(mac)).toEqual([30]));
    expect(readSignIn((await mac.session.accountKey()) ?? "")).toEqual(next);
    await vi.waitFor(() => expect(projection.atom.get().living?.units).toBe(100));
    await phone.session
      .replica()
      .sync()
      .catch(() => {});
    expect(phone.state()).toBe("expired");
  });

  it("opens with a passkey on a device that does not have the key, until that one is taken away", async () => {
    const server = memoryServer();
    const mac = device(server);
    const unknown = { name: "AqMoneyError", code: "unknown_passkey" };
    const [first, second] = [newPasskey(), newPasskey()];
    await expect(mac.session.addPasskey(first)).rejects.toThrow(NoSessionError);

    // for an account that was just made, and is not open yet
    const { signIn } = await mac.session.makeAccount(server.url);
    await mac.session.addPasskey(first, signIn);
    await mac.session.startAccount(signIn, { currency: ruble, language: "en" });
    await mac.session.addPasskey(second);
    await spend(mac, 30);
    expect(await passkeySignIn(second.secret, server.url)).toEqual(signIn);
    const phone = device(server);
    await phone.session.openAccount(await passkeySignIn(first.secret, server.url));
    expect(spent(phone)).toEqual([30]);

    const listed = await phone.session.savedSetup().passkeys();
    expect(listed.map(({ about }) => about)).toEqual([first.about, second.about]);
    await phone.session.savedSetup().removePasskey(listed[0]?.id ?? "");
    await expect(passkeySignIn(first.secret, server.url)).rejects.toMatchObject(unknown);
    await mac.session.replaceAccountKey(signInOf(server));
    await expect(passkeySignIn(second.secret, server.url)).rejects.toMatchObject(unknown);
  });

  it("goes on without a network when the one that replaced the key was the last request", async () => {
    const { server, signIn } = await newAccount();
    const mac = device({
      ...server,
      fetch: async (input, init) => {
        const answer = await server.fetch(input, init);
        server.state.offline ||= init?.method === "PUT" && String(input).endsWith("/v1/account");
        return answer;
      },
    });
    await mac.session.openAccount(signIn);
    await spend(mac, 30);
    const next = signInOf(server);
    await mac.session.replaceAccountKey(next);
    expect(server.state.offline).toBe(true);
    await vi.waitFor(() => expect(spent(mac)).toEqual([30]));
    await spend(mac, 5);
    const again = device(server, mac.storage);
    expect(await again.open()).toBe("ready");
    await vi.waitFor(() => expect(spent(again)).toEqual([5, 30]));
    server.state.offline = false;
    await again.session.replica().sync();
    const phone = device(server);
    await phone.session.openAccount(next);
    expect(spent(phone)).toEqual([5, 30]);
  });

  it("is joined by a second try when the first one got as far as the key", async () => {
    const { mac, server } = await newAccount();
    const given = readSignIn(await mac.session.people().invite("Aigul"));
    if (!given) {
      throw new Error("an invitation is a key");
    }
    const guest = device({
      ...server,
      fetch: async (input, init) => {
        const answer = await server.fetch(input, init);
        if (init?.method === "PUT" && String(input).endsWith("/v1/account")) {
          server.state.offline = true;
          throw new TypeError("Failed to fetch");
        }
        return answer;
      },
    });
    const own = signInOf(server);
    await expect(guest.session.join(given, own)).rejects.toThrow("Failed to fetch");
    server.state.offline = false;
    await guest.session.join(given, own);
    expect(guest.state()).toBe("ready");
    await expect(guest.session.join(given, signInOf(server))).rejects.toMatchObject(wrongKey);
  });

  it("does not take the place of another that was signed in to meanwhile", async () => {
    const { server, signIn: first } = await newAccount();
    const { signIn: second } = await newAccount(server);
    /** The answer that is on its way until `arrive`. */
    let slow: ((method: string) => boolean) | undefined;
    let arrive: (() => void) | undefined;
    const mac = device({
      ...server,
      fetch: async (input, init) => {
        const answer = await server.fetch(input, init);
        if (slow?.(init?.method ?? "GET")) {
          slow = undefined;
          await new Promise<void>((resolve) => {
            arrive = resolve;
          });
        }
        return answer;
      },
    });
    slow = () => true;
    const late = mac.session.openAccount(first);
    await vi.waitFor(() => expect(slow).toBeUndefined());
    await mac.session.openAccount(second);
    arrive?.();
    await expect(late).rejects.toBeInstanceOf(SessionChangedError);
    expect(readSignIn((await mac.session.accountKey()) ?? "")).toEqual(second);

    slow = (method) => method === "DELETE";
    const deleting = mac.session.deleteAccount();
    await vi.waitFor(() => expect(slow).toBeUndefined());
    await mac.session.openAccount(first);
    arrive?.();
    await deleting;
    expect(server.vaults.size).toBe(1);
    expect(mac.state()).toBe("ready");
    expect(readSignIn((await mac.session.accountKey()) ?? "")).toEqual(first);
  });

  it("loses nothing that was entered when its copy here cannot be read", async () => {
    const { mac, server, signIn } = await newAccount();
    server.state.offline = true;
    await spend(mac, 30);
    mac.storage.records.delete("place");
    const again = device(server, mac.storage);
    await again.open();
    await vi.waitFor(() => expect(again.session.replica().status().queued).toBe(2));
    server.state.offline = false;
    await again.session.replica().sync();
    const phone = device(server);
    await phone.session.openAccount(signIn);
    expect(spent(phone)).toEqual([30]);
  });

  it.each([
    { sealed: true, kept: "behind the lock" },
    { sealed: false, kept: "without one" },
  ])("is moved with what was not sent yet, kept $kept", async ({ sealed }) => {
    const server = memoryServer();
    const old = await OpenAccount.create(
      new Api(server.url, newAccountKey(), { fetch: server.fetch }),
      1_000_001,
    );
    await old.start({ currency: ruble, language: "en" });
    const change = old.copy();
    const [, id = "", row = {}] = change.put.find(([kind]) => kind === "account") ?? [];
    const moved = { member: 1_000_001, members: 0, change, settings: {}, setup: null, state: "1" };
    const left = new Map<string, unknown>([
      ["owner", "1"],
      ["sign-in", { id: "1", token: "access", aqmoney: { server: server.url } }],
      ["collection:user", [{ id: 1_000_001 }]],
      ["outbox:1", { account: [{ ...row, title: "Entered offline", changed: now() }] }],
      ["note:qaramoney-projection", '{"living":{"units":100,"instrument":643},"plans":[]}'],
    ]);
    const storage = memoryStorage();
    const lock = new DeviceLock(storage);
    const password = "a long password";
    if (sealed) {
      await lock.protect(password);
      await lock.storage.commit(left);
    } else {
      left.delete("owner");
      await storage.commit(left);
    }
    const fetching: typeof fetch = async (input, init) =>
      String(input).endsWith("/v1/move")
        ? init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : Response.json(moved)
        : server.fetch(input, init);
    const mac = device({ ...server, fetch: fetching }, storage, lock);
    expect(await mac.session.earlierServer()).toBe(server.url);
    const signIn = signInOf(server);
    const moving = mac.session.moveAccount(signIn, { email: "dana@example.com", password });
    if (!sealed) {
      await vi.waitFor(() => expect(mac.state()).toBe("unprotected"));
      await mac.session.protect(password);
    }
    expect(await moving).toBe(false);
    await vi.waitFor(() => expect(mac.session.replica().status().queued).toBe(0));
    expect(mac.rows("account").find((account) => account.id === id)?.title).toBe("Entered offline");
    expect(projection.atom.get().living?.units).toBe(100);
    const phone = device(server);
    await phone.session.openAccount(signIn);
    expect(phone.rows("account")[0]?.title).toBe("Entered offline");
  });

  it("is deleted whole, from its server and from this device", async () => {
    const { mac, server, signIn } = await newAccount();
    await spend(mac, 30);
    await mac.session.deleteAccount();
    expect(mac.state()).toBe("empty");
    expect(mac.storage.records.size).toBe(0);
    expect([server.vaults.size, server.logins.size]).toEqual([0, 0]);
    await expect(mac.session.openAccount(signIn)).rejects.toMatchObject(wrongKey);
  });

  it("is as empty as before when what it starts with fails, and its key goes on working", async () => {
    const server = memoryServer();
    const mac = device(server);
    const { signIn, text } = await mac.session.makeAccount(server.url);
    expect(readSignIn(text)).toEqual(signIn);
    const start = { currency: ruble, language: "en" } as const;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("zenmoney.ru")
        ? Response.json({}, { status: 401 })
        : server.fetch(input, init),
    );
    await expect(
      mac.session.startAccount(signIn, { ...start, zenmoneyToken: "z" }),
    ).rejects.toMatchObject({ code: "zenmoney_token_rejected" });
    expect(mac.storage.records.size).toBe(0);
    // the page was closed there and the key entered again
    expect(await mac.session.openAccount(signIn)).toEqual({ next: "start" });
    await mac.session.startAccount(signIn, start);
    expect(mac.rows("tag").length).toBeGreaterThan(10);
    expect(await device(server).session.openAccount(signIn)).toMatchObject({ next: "nothing" });
  });

  it("keeps a ZenMoney reader's token and settings, and goes with them", async () => {
    const server = memoryServer();
    const mac = device(server);
    const { signIn } = await mac.session.makeAccount(server.url);
    const link = { server: server.url, key: signIn.token };
    const setup = linkedSetup(link);
    await setup.check();
    await expect(
      linkedSetup({ ...link, key: signInOf(server).token }).check(),
    ).rejects.toMatchObject(wrongKey);
    await setup.save({ backend: "zenmoney", zenmoneyToken: "secret" });
    expect(await mac.session.openAccount(signIn)).toEqual({
      next: "choose",
      zenmoneyToken: "secret",
    });
    expect(await mac.session.openAccount(signIn, true)).toEqual({ next: "start" });
    await setup.clear();
    expect(server.logins.size).toBe(0);
    // an account with something in it stays
    const { server: other, signIn: full } = await newAccount();
    const kept = linkedSetup({ server: other.url, key: full.token });
    await kept.savePreferences({ locale: '"en"' });
    await kept.clear();
    expect(await kept.preferences()).toEqual({});
    expect(other.logins.size).toBe(1);
  });

  it("is not deleted with the settings when another device has just filled it", async () => {
    const server = memoryServer();
    const mac = device(server);
    const { signIn } = await mac.session.makeAccount(server.url);
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE" && String(input).includes("/v1/account")) {
        vi.stubGlobal("fetch", server.fetch);
        await mac.session.startAccount(signIn, { currency: ruble, language: "en" });
      }
      return server.fetch(input, init);
    });
    await linkedSetup({ server: server.url, key: signIn.token }).clear();
    expect(mac.state()).toBe("ready");
    expect(server.vaults.size).toBe(1);
  });
});
