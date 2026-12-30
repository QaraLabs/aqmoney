// "Also write to ZenMoney": while it is on, every push the app sends to an AqMoney server is also sent to ZenMoney
// from the browser, so both hold the change at once. The AqMoney server stays primary: the replica follows it alone,
// and a mirrored push never fails, delays or undoes the save. What ZenMoney did not get is counted as "behind" until
// "Sync with ZenMoney" brings the two level; ZenMoney refusing the token turns the mirror off.
//
// It also brings ZenMoney's own changes here: with the app's sync (at most every five minutes, or at once on "Sync
// now") the server compares the two in a dry run, and a run with something to do is applied right away, unless it
// would delete something here because ZenMoney deleted it. Then nothing is applied and the reader reviews it in "Sync
// with ZenMoney". Deletions going the other way are the reader's own deletions here, already mirrored, so they do not
// ask. The real run can still take in a ZenMoney deletion made in the seconds after its dry run; that is accepted.
//
// Rows are rewritten for ZenMoney: `user` is the ZenMoney user's id, and every instrument id (`instrument` and the
// `*Instrument` fields) is the ZenMoney id of the currency with the same code, because the two dictionaries need not
// share ids. A row whose currency ZenMoney lacks is not sent. The user's own row (main currency, month start) is not
// mirrored, and neither are the dictionaries the app never writes.
//
// Not recorded, ours: that ZenMoney answers a pull with `forceFetch` and a recent `serverTimestamp` by the user and
// the currencies alone, which is what turning the mirror on relies on to avoid downloading the whole account.
import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import type { ZenMoneySyncReport } from "#/shared/api/aqmoney/account.ts";

import { ZenMoneyError } from "./client.ts";
import type { DiffClient } from "./client.ts";
import type { DiffPayload, Entities, Instrument, PayloadKey } from "./schema.ts";
import type { DataSource } from "./source.ts";
import type { MirrorRecord } from "./storage.ts";

export interface MirrorStatus {
  readonly enabled: boolean;
  /** ZenMoney missed a change since the last "Sync with ZenMoney". */
  readonly behind: boolean;
  /** ZenMoney refused the token, so the mirror was turned off. */
  readonly refused: boolean;
  /** ZenMoney deleted something that is still here; nothing was applied until the reader reviews it. */
  readonly review: boolean;
}

export const MIRROR_OFF: MirrorStatus = {
  enabled: false,
  behind: false,
  refused: false,
  review: false,
};

/** One run of the server's two-way sync with ZenMoney (aqmoney/account.ts `syncZenMoney`). */
export type ZenMoneySyncRun = (token: string, dryRun: boolean) => Promise<ZenMoneySyncReport>;

/** The least time between two automatic catch-ups: each one is a request to ZenMoney, which rate-limits. */
export const CATCH_UP_MS = 5 * 60_000;

const changes = ({ pushed, pulled }: ZenMoneySyncReport) =>
  [...Object.values(pushed), ...Object.values(pulled)].reduce((sum, n) => sum + n, 0);

const LOCK = "aqmoney-zenmoney-sync";
const locks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

/** Across tabs: one sync with ZenMoney at a time; this one waits its turn. */
export function exclusiveZenMoneySync<T>(job: () => Promise<T>): Promise<T> {
  return locks()?.request(LOCK, job) ?? job();
}

/** The rows that go to ZenMoney, referenced objects first. */
const MIRRORED = [
  "account",
  "tag",
  "merchant",
  "reminder",
  "reminderMarker",
  "transaction",
  "budget",
] as const satisfies ReadonlyArray<PayloadKey>;

const isInstrumentKey = (key: string) => key === "instrument" || key.endsWith("Instrument");

/** `row` for ZenMoney, or undefined when a currency it uses has no counterpart there. */
function mapRow<T extends object>(
  row: T,
  user: number,
  toZenMoney: (id: number) => number | undefined,
): T | undefined {
  const out: T = { ...row, user };
  for (const [key, value] of Object.entries(out)) {
    if (!isInstrumentKey(key) || typeof value !== "number") {
      continue;
    }
    const id = toZenMoney(value);
    if (id === undefined) {
      return undefined;
    }
    Reflect.set(out, key, id);
  }
  return out;
}

/** A payload seen through one generic key, so reads and writes of `payload[key]` keep the row type of `K`. */
type Slice<K extends PayloadKey> = { [P in K]?: Array<Entities[P]> };

/** Maps `from[key]` into `out[key]`; returns how many rows could not be mapped. */
function mapInto<K extends PayloadKey>(
  out: Slice<K>,
  from: Slice<K>,
  key: K,
  map: (row: Entities[K]) => Entities[K] | undefined,
): number {
  const rows: Array<Entities[K]> | undefined = from[key];
  if (!rows) {
    return 0;
  }
  const kept: Array<Entities[K]> = [];
  for (const row of rows) {
    const mapped = map(row);
    if (mapped) {
      kept.push(mapped);
    }
  }
  if (kept.length > 0) {
    out[key] = kept;
  }
  return rows.length - kept.length;
}

/**
 * What to send to ZenMoney for a push to the server: the rows and deletions mapped, and how many rows were left out.
 * `serverInstruments` is the server's own currency list.
 */
export function mirrorPayload(
  changes: DiffPayload,
  mirror: Pick<MirrorRecord, "user" | "instruments">,
  serverInstruments: Iterable<Pick<Instrument, "id" | "shortTitle">>,
) {
  const codeOf = new Map<number, string>();
  for (const { id, shortTitle } of serverInstruments) {
    codeOf.set(id, shortTitle);
  }
  const idOf = new Map(mirror.instruments.map(({ id, code }) => [code, id]));
  const toZenMoney = (id: number) => {
    const code = codeOf.get(id);
    return code === undefined ? undefined : idOf.get(code);
  };

  const payload: DiffPayload = {};
  let skipped = 0;
  for (const key of MIRRORED) {
    skipped += mapInto(payload, changes, key, (row) => mapRow(row, mirror.user, toZenMoney));
  }
  mapInto(payload, changes, "deletion", (row) => ({ ...row, user: mirror.user }));
  return { payload, skipped };
}

const now = () => Math.floor(Date.now() / 1000);

export interface MirrorDeps {
  /** A diff client for ZenMoney with this token. */
  client: (token: string) => DiffClient;
  /** Keeps the mirror (null: nothing) on this device. */
  save: (mirror: MirrorRecord | null) => Promise<void>;
  /** The mirror's state changed. */
  publish: (status: MirrorStatus) => void;
  /** Optional shared persistence of the last catch-up time across reloads and tabs. */
  catchUpClock?: {
    read(): number;
    write(at: number): void;
    clear(): void;
  };
}

/** The mirror of one open session. */
export class ZenMoneyMirror {
  private record: MirrorRecord | null;
  private refused = false;
  private review = false;
  private lastCatchUp = Number.NEGATIVE_INFINITY;
  private catchingUp: Promise<boolean> | null = null;
  /** Mirrored pushes go out one at a time, in the order the saves were made. */
  private tail: Promise<void> = Promise.resolve();
  private instruments: () => Iterable<Pick<Instrument, "id" | "shortTitle">> = () => [];

  constructor(
    initial: MirrorRecord | null,
    private readonly deps: MirrorDeps,
  ) {
    this.record = initial;
  }

  get status(): MirrorStatus {
    return {
      enabled: this.record !== null,
      behind: this.record?.behind ?? false,
      refused: this.refused,
      review: this.review,
    };
  }

  /** The stored ZenMoney token, for "Sync with ZenMoney" to use without asking. */
  get token(): string | null {
    return this.record?.token ?? null;
  }

  /** Where the server's currencies are read from: the replica's. */
  attach(instruments: () => Iterable<Pick<Instrument, "id" | "shortTitle">>): void {
    this.instruments = instruments;
  }

  /** The source with its pushes also sent to ZenMoney once the server has accepted them. */
  wrap(source: DataSource): DataSource {
    return {
      ...source,
      push: async (changes, serverTimestamp) => {
        const answer = await source.push(changes, serverTimestamp);
        const record = this.record;
        if (record) {
          this.tail = this.tail.then(() => this.push(record, changes));
        }
        return answer;
      },
    };
  }

  /**
   * Turns the mirror on after one ZenMoney pull that returns the user and the currency list, which also proves the
   * token. Rejects with ZenMoneyError (401/403 for a token ZenMoney refuses) and keeps nothing.
   */
  async enable(token: string): Promise<void> {
    const at = now();
    const answer = await this.deps.client(token).diff({
      currentClientTimestamp: at,
      serverTimestamp: at,
      forceFetch: ["instrument", "user"],
    });
    // ZenMoney lists the signed-in user first
    const user = answer.user?.[0]?.id;
    if (user === undefined) {
      throw new ZenMoneyError(502, null);
    }
    const record: MirrorRecord = {
      token,
      user,
      instruments: (answer.instrument ?? []).map(({ id, shortTitle }) => ({
        id,
        code: shortTitle,
      })),
      behind: false,
    };
    await this.deps.save(record);
    this.record = record;
    this.refused = false;
    this.deps.publish(this.status);
  }

  /** Turns the mirror off and forgets the ZenMoney token. */
  async disable(refused = false): Promise<void> {
    this.record = null;
    this.refused = refused;
    this.review = false;
    this.deps.catchUpClock?.clear();
    this.deps.publish(this.status);
    await this.deps.save(null);
  }

  /** "Sync with ZenMoney" brought the two level. */
  level(): Promise<void> {
    if (this.review) {
      this.review = false;
      this.deps.publish(this.status);
    }
    return this.setBehind(false);
  }

  /**
   * Brings ZenMoney's changes here and sends what it missed (see the top of this file). `force` skips the five-minute
   * wait. Resolves true when it wrote something, so the replica should pull; never rejects: a failure waits for the
   * next try, and ZenMoney refusing the token turns the mirror off.
   */
  catchUp(run: ZenMoneySyncRun, force = false): Promise<boolean> {
    if (this.catchingUp) {
      return this.catchingUp;
    }
    const token = this.record?.token;
    const last = Math.max(
      this.lastCatchUp,
      this.deps.catchUpClock?.read() ?? Number.NEGATIVE_INFINITY,
    );
    if (!token || (!force && Date.now() - last < CATCH_UP_MS)) {
      return Promise.resolve(false);
    }
    const at = Date.now();
    this.lastCatchUp = at;
    this.deps.catchUpClock?.write(at);
    // another tab syncing with ZenMoney now does this tab's catch-up too
    const job = (
      locks()?.request(LOCK, { ifAvailable: true }, (lock) =>
        lock ? this.runCatchUp(run, token) : false,
      ) ?? this.runCatchUp(run, token)
    ).finally(() => (this.catchingUp = null));
    this.catchingUp = job;
    return job;
  }

  private async runCatchUp(run: ZenMoneySyncRun, token: string): Promise<boolean> {
    try {
      const dry = await run(token, true);
      // turned off, or on again with another token, while this waited
      if (this.record?.token !== token) {
        return false;
      }
      if (dry.pulled.deletion > 0) {
        if (!this.review) {
          this.review = true;
          this.deps.publish(this.status);
        }
        return false;
      }
      if (changes(dry) > 0) {
        await run(token, false);
      }
      await this.level();
      return changes(dry) > 0;
    } catch (error) {
      if (error instanceof AqMoneyError && error.code === "zenmoney_token_rejected") {
        await this.disable(true).catch(() => {});
      }
      return false;
    }
  }

  private async setBehind(behind: boolean): Promise<void> {
    const record = this.record;
    if (!record || record.behind === behind) {
      return;
    }
    this.record = { ...record, behind };
    this.deps.publish(this.status);
    // after a failed write the warning is lost on a reload; the data is not
    await this.deps.save(this.record).catch(() => {});
  }

  /** Never rejects: a failed mirrored push is a warning, not an error of the save. */
  private async push(record: MirrorRecord, changes: DiffPayload): Promise<void> {
    // turned off, or on again with another token, while this waited
    if (this.record?.token !== record.token) {
      return;
    }
    const { payload, skipped } = mirrorPayload(changes, record, this.instruments());
    if (skipped > 0) {
      await this.setBehind(true);
    }
    // the API wants currentClientTimestamp >= every `changed` sent
    let clock = now();
    let rows = 0;
    for (const list of Object.values(payload)) {
      for (const row of list) {
        rows++;
        if ("changed" in row && typeof row.changed === "number") {
          clock = Math.max(clock, row.changed);
        }
      }
    }
    if (rows === 0) {
      return;
    }
    try {
      await this.deps
        .client(record.token)
        .diff({ ...payload, currentClientTimestamp: clock, serverTimestamp: now() });
    } catch (error) {
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        await this.disable(true).catch(() => {});
      } else {
        await this.setBehind(true);
      }
    }
  }
}
