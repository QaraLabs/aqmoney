// An AqMoney account open on this device. The rules run here, over its documents in memory, and the server gets sealed
// entries. Apps speak ZenMoney's diff protocol to it, as they do to ZenMoney itself.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";

import * as Backup from "../backup/Backup.ts";
import * as Json from "../json/Json.ts";
import * as Suggest from "../suggest/Suggest.ts";
import type * as Access from "../sync/access.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import type { Account, Api, Keyring, Moved } from "../vault/api.ts";
import { randomBytes } from "../vault/primitives.ts";
import { Vault } from "../vault/Vault.ts";
import type { Entry } from "../vault/Vault.ts";
import * as Importer from "../zenmoney/Importer.ts";
import * as Links from "../zenmoney/Links.ts";
import * as Synchronizer from "../zenmoney/Synchronizer.ts";
import * as ZenMoneyClient from "../zenmoney/ZenMoneyClient.ts";
import { starter } from "./starter.ts";

/** A signed-in login's place in an account, with the key that opens it. */
export type Place = Account & { readonly keyring: Keyring };

const Rows = Schema.Array(Schema.Record(Schema.String, Schema.Unknown));
const Dictionary = Schema.Struct({ instrument: Rows, country: Rows, company: Rows });
const decodeDictionary = Schema.decodeUnknownSync(Dictionary);

/** The currencies and countries, the same for everyone. */
export interface Shared {
  readonly etag: string;
  readonly rows: typeof Dictionary.Type;
}

/** What a device keeps of an account, to open it again without the network. */
export interface Kept {
  readonly place: Place;
  readonly entries: ReadonlyArray<Entry>;
  readonly shared: Shared | undefined;
}

/** What is new since the device last stored it. */
export interface Unstored {
  readonly place: Place | undefined;
  readonly entries: ReadonlyArray<Entry>;
  readonly shared: Shared | undefined;
}

/** The rules of the account, or ZenMoney, refused. `code` is for the app to word. */
export class Refused extends Error {
  readonly code: string;
  /** unknown_instrument: the currency codes this account does not know. */
  readonly codes: ReadonlyArray<string>;
  /** Which object and property was refused; never an amount. */
  readonly detail: string | undefined;
  constructor(
    code: string,
    { codes = [], detail }: { codes?: ReadonlyArray<string>; detail?: string | undefined } = {},
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "Refused";
    this.code = code;
    this.codes = codes;
    this.detail = detail;
  }
}

/** New rates come every six hours. */
const SHARED_FOR = 60 * 60_000;

/** A new account's keys, for a person its documents know by `member`. */
const newPlace = (member: number): Place => ({
  member,
  owner: true,
  epoch: 1,
  members: [member],
  keyring: { vault: crypto.randomUUID(), epoch: 1, key: randomBytes(32) },
});

const layerSync = (vault: Vault): Layer.Layer<Documents.Documents | Sync.Sync> =>
  Sync.layer.pipe(
    Layer.provide(Suggest.layerTagSuggester),
    Layer.provideMerge(Documents.layer(vault.book, vault.keeper)),
  );

const layerRules = (vault: Vault) =>
  Layer.mergeAll(Backup.layer.pipe(Layer.provideMerge(Importer.layer)), Synchronizer.layer).pipe(
    Layer.provideMerge(Links.layer),
    Layer.provideMerge(layerSync(vault)),
    Layer.provide(ZenMoneyClient.layer),
    Layer.provide(FetchHttpClient.layer),
    // ZenMoney's server is asked what it needs and told nothing of how the app works.
    Layer.provide(Layer.succeed(HttpClient.TracerPropagationEnabled, false)),
  );
type Services = Layer.Success<ReturnType<typeof layerRules>>;

/** The device's clock, set by the server's: a change is dated by it, and the newer one of two wins. */
const corrected = (clock: Clock.Clock, ahead: () => number): Clock.Clock => {
  const now = () => clock.currentTimeMillisUnsafe() + ahead();
  return {
    currentTimeMillisUnsafe: now,
    currentTimeMillis: Effect.sync(now),
    currentTimeNanosUnsafe: () => BigInt(now()) * 1_000_000n,
    currentTimeNanos: Effect.sync(() => BigInt(now()) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: clock.monotonicTimeNanos,
    sleep: (duration) => clock.sleep(duration),
  };
};

type Failure =
  | Documents.KeepFailed
  | Effect.Error<ReturnType<Sync.Sync["Service"]["diff"]>>
  | Effect.Error<ReturnType<Importer.Importer["Service"]["importAccount"]>>
  | Effect.Error<ReturnType<Synchronizer.Synchronizer["Service"]["synchronize"]>>
  | Effect.Error<ReturnType<Backup.Backup["Service"]["restore"]>>
  | Effect.Error<ReturnType<Sync.Sync["Service"]["push"]>>;

function refusalOf(failure: Exclude<Failure, Documents.KeepFailed>): Refused {
  switch (failure._tag) {
    case "ValidationError":
      return new Refused("invalid_change", { detail: failure.message });
    case "ServerError":
    case "Conflict":
      return new Refused("invalid_change");
    case "AccountNotEmpty":
      return new Refused("account_not_empty");
    case "UnknownInstrument":
      return new Refused("unknown_instrument", { codes: failure.codes });
    case "InvalidZenMoneyData":
      return new Refused("invalid_zenmoney_data", { detail: failure.detail });
    case "InvalidBackup":
      return new Refused("invalid_backup");
    case "TokenRejected":
      return new Refused("zenmoney_token_rejected");
    case "ZenMoneyRejected":
      return new Refused("zenmoney_rejected", { detail: failure.detail });
    case "ZenMoneyUnavailable":
      return new Refused(
        failure.reason === "size" ? "zenmoney_account_too_large" : "zenmoney_unavailable",
      );
    case "NotLinked":
      return new Refused("not_linked");
  }
}

export class OpenAccount {
  readonly api: Api;
  private readonly vault: Vault;
  private readonly runtime;
  private known: Place;
  /** The place with a newer key, until an entry opens with that. */
  private coming: Place | undefined;
  private shared: Shared | undefined;
  /** When the shared data was last asked for. */
  private sharedAt = Number.NEGATIVE_INFINITY;
  /** What this device has stored. */
  private kept: { readonly place: Place | undefined; readonly shared: Shared | undefined };
  private constructor(api: Api, place: Place, shared?: Shared) {
    this.api = api;
    this.known = place;
    this.kept = { place: undefined, shared };
    this.vault = new Vault(place.keyring.vault, place.keyring, api.store, async () => {
      this.known = this.place;
      this.coming = await api.open();
      return this.coming.keyring;
    });
    this.runtime = ManagedRuntime.make(layerRules(this.vault));
    if (shared) {
      this.takeShared(shared);
    }
  }

  /** Opens what this device keeps, without the network. */
  static async reopen(api: Api, { entries, place, shared }: Kept): Promise<OpenAccount> {
    const account = new OpenAccount(api, place, shared);
    account.kept = { place, shared };
    await account.vault.load(entries);
    return account;
  }

  /** Signs in: the login's place comes from the server, and so does everything else. */
  static async signIn(api: Api): Promise<OpenAccount> {
    const account = new OpenAccount(api, await api.open());
    await account.refresh();
    return account;
  }

  /** Makes a new account for the api's account key. It is empty until `start`. */
  static async create(api: Api, member = 1): Promise<OpenAccount> {
    const place = newPlace(member);
    await api.create(place.member, place.keyring);
    const account = new OpenAccount(api, place);
    await account.refresh();
    return account;
  }

  /**
   * Makes an account out of one the server could read. It is compared with what came out of the old one, as another
   * device reads it, before the caller may delete that.
   */
  static async moveIn(api: Api, { change, member, settings, setup }: Moved): Promise<OpenAccount> {
    const account = await OpenAccount.create(api, member);
    try {
      await account.run(account.vault.fill(change));
      const again = await OpenAccount.signIn(api);
      const same = JSON.stringify(again.copy()) === JSON.stringify(account.copy());
      await again.close();
      if (!same || account.copy().put.length !== change.put.length) {
        throw new Refused("move_differs");
      }
      if (Object.keys(settings).length > 0) {
        await api.saveRecord("settings", 0, settings);
      }
      if (setup !== null) {
        await api.saveRecord("setup", 0, setup);
      }
      return account;
    } catch (error) {
      await api.remove().catch(() => {});
      throw error;
    }
  }

  private get place(): Place {
    return this.coming?.keyring.epoch === this.vault.epoch ? this.coming : this.known;
  }

  get owner(): boolean {
    return this.place.owner;
  }

  /** The number the account's documents know the signed-in person by. */
  get member(): number {
    return this.place.member;
  }

  /** Nothing was ever written: the one who made it did not get to the end. */
  get empty(): boolean {
    return this.vault.head === 0;
  }

  unstored(): Unstored {
    const { place, shared } = this;
    return {
      place: place === this.kept.place ? undefined : place,
      entries: this.vault.unstored(),
      shared: shared === this.kept.shared ? undefined : shared,
    };
  }

  /** The device stored these. */
  stored({ entries, place = this.kept.place, shared = this.kept.shared }: Unstored): void {
    this.vault.stored(entries);
    this.kept = { place, shared };
  }

  /** Takes in what other devices did, and the currencies' new rates. */
  async refresh(): Promise<void> {
    await Promise.all([this.run(this.vault.refresh), this.refreshShared()]);
  }

  /** Puts one full copy in place of a long list of entries, when it is worth it. */
  async compact(): Promise<void> {
    await this.run(this.vault.compact);
  }

  /**
   * ZenMoney's diff: writes what the request holds, by ZenMoney's rules, and answers with what changed since its
   * `serverTimestamp`, which counts this opening's changes and means nothing to another one.
   */
  diff(request: Json.Members): Promise<Sync.Result> {
    return this.run(
      Effect.flatMap(Sync.Sync, (sync) => sync.diff(this.caller, Json.fromPlain(request))),
    );
  }

  /** What a new account starts with: a debt account and some categories. */
  async start(currency: number, language: "en" | "ru" | "kk"): Promise<void> {
    await this.run(starter({ id: this.member, currency, language }));
  }

  /** Every document and tombstone, to compare two openings. */
  copy(): Documents.Change {
    return this.vault.book.copy();
  }

  importZenMoney(token: string): Promise<Importer.Imported> {
    return this.ownerOnly(
      Effect.flatMap(Importer.Importer, (importer) =>
        importer.importAccount(this.space, Redacted.make(token)),
      ),
    );
  }

  syncZenMoney(token: string, dryRun: boolean): Promise<Synchronizer.Report> {
    return this.ownerOnly(
      Effect.flatMap(Synchronizer.Synchronizer, (synchronizer) =>
        synchronizer.synchronize(this.space, Redacted.make(token), dryRun),
      ),
    );
  }

  restoreBackup(file: Json.Members): Promise<Importer.Imported> {
    return this.ownerOnly(
      Effect.flatMap(Backup.Backup, (backup) => backup.restore(this.space, file)),
    );
  }

  /** The signed-in user and the space their documents belong to. */
  get caller(): Access.Caller {
    return { user: this.member, space: this.space };
  }

  /** The account's documents and sync rules, for Effect services that run beside it. */
  get layer(): Layer.Layer<Documents.Documents | Sync.Sync> {
    return layerSync(this.vault);
  }

  /** Runs an effect on this account's server-aligned clock. */
  withClock<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> {
    // Asked each time: a change that runs again on newer entries has just heard the server's time.
    return Effect.updateService(effect, Clock.Clock, (clock) =>
      corrected(clock, () => this.api.ahead),
    );
  }

  /** Lets go of everything in memory. */
  async close(): Promise<void> {
    await this.runtime.dispose();
    this.vault.clear();
  }

  /** The owner's number names the whole account in its documents. */
  private get space(): number {
    for (const { row } of this.vault.book.kind(this.member, "user").values()) {
      if (row["parent"] === null && typeof row["id"] === "number") {
        return row["id"];
      }
    }
    return this.member;
  }

  private ownerOnly<A>(effect: Effect.Effect<A, Failure, Services>): Promise<A> {
    return this.owner ? this.run(effect) : Promise.reject(new Refused("main_user_only"));
  }

  private takeShared(shared: Shared): void {
    this.shared = shared;
    this.vault.book.setDictionary(
      Object.entries(shared.rows).flatMap(([kind, rows]) =>
        rows.map((row) => [kind, String(row["id"]), row] as const),
      ),
    );
  }

  private async refreshShared(): Promise<void> {
    if (Date.now() - this.sharedAt < SHARED_FOR) {
      return;
    }
    const answer = await this.api.dictionary(this.shared?.etag);
    this.sharedAt = Date.now();
    if (answer !== undefined) {
      const shared = { etag: answer.etag, rows: decodeDictionary(answer.rows) };
      await this.run(this.vault.book.turn.withPermit(Effect.sync(() => this.takeShared(shared))));
    }
  }

  private async run<A>(effect: Effect.Effect<A, Failure, Services>): Promise<A> {
    const result = await this.runtime.runPromise(this.withClock(Effect.result(effect)));
    if (Result.isSuccess(result)) {
      return result.success;
    }
    // What kept the change from the server is for the caller to tell apart: no network, a refusal, a broken history.
    throw result.failure._tag === "KeepFailed" ? result.failure.cause : refusalOf(result.failure);
  }
}
