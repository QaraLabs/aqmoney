import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Result from "effect/Result";
import * as TestClock from "effect/testing/TestClock";

import * as Documents from "../sync/Documents.ts";
import { fromFrames } from "./frames.ts";
import { fromBase64, primitives, randomBytes, toBase64 } from "./primitives.ts";
import { HistoryBroken, Vault } from "./Vault.ts";
import type { Entry, Listing, Store, VaultKey } from "./Vault.ts";
import { derive, sealJson, Unreadable } from "./seal.ts";

const space = 1;

/** The server: it holds entries it cannot read. */
class Server implements Store {
  entries: Array<Entry> = [];
  epoch = 1;
  /** Set to have the server lie about what it holds. */
  lie: (listing: Listing) => Listing = (listing) => listing;
  get head() {
    return this.entries.at(-1)?.seq ?? 0;
  }
  readonly read = async (after: number) => {
    const copy = this.entries.findLastIndex((entry) => entry.copy && entry.seq > after);
    const entries =
      copy < 0 ? this.entries.filter((entry) => entry.seq > after) : this.entries.slice(copy);
    return this.lie({ head: this.head, epoch: this.epoch, entries });
  };
  readonly append = async (entry: Entry) => {
    if (entry.seq !== this.head + 1 || entry.epoch !== this.epoch) {
      return false;
    }
    this.entries = entry.copy ? [entry] : [...this.entries, entry];
    return true;
  };
}

const key = { epoch: 1, key: randomBytes(32) };

const device = (server: Store, held = key, renew = async () => held) => {
  const vault = new Vault("vault", held, server, renew);
  const documents = Documents.make(vault.book, vault.keeper);
  const write = (id: string, title: string) =>
    documents.transaction(documents.put(space, "tag", id, 1, { id, title, changed: 1 }));
  const titles = Effect.map(documents.ofKinds(space, ["tag"]), (rows) =>
    Object.fromEntries(rows.map(({ id, row }) => [id, row["title"]])),
  );
  return { vault, documents, write, titles };
};

const failure = <A>(effect: Effect.Effect<A, Documents.KeepFailed>) =>
  Effect.map(Effect.result(effect), (result) =>
    Result.isFailure(result) ? result.failure.cause : undefined,
  );

describe("two devices", () => {
  it.effect("see each other's changes, and write on top of them", () =>
    Effect.gen(function* () {
      const server = new Server();
      const [mac, phone] = [device(server), device(server)];
      yield* mac.write("a", "Food");
      yield* phone.vault.refresh;
      assert.deepStrictEqual(yield* phone.titles, { a: "Food" });
      yield* mac.write("b", "Home");
      // The phone has not seen it, and its own change still goes in, after it.
      yield* phone.write("c", "Travel");
      assert.deepStrictEqual(yield* phone.titles, { a: "Food", b: "Home", c: "Travel" });
      yield* mac.vault.refresh;
      assert.deepStrictEqual(yield* mac.titles, yield* phone.titles);
      assert.strictEqual(server.head, 3);
    }),
  );

  it.effect("go on from what each has stored, without the network", () =>
    Effect.gen(function* () {
      const server = new Server();
      const mac = device(server);
      yield* mac.write("a", "Food");
      yield* mac.write("a", "Groceries");
      const stored = mac.vault.unstored();
      assert.lengthOf(stored, 2);
      mac.vault.stored(stored);
      assert.lengthOf(mac.vault.unstored(), 0);
      const offline = device({
        read: () => Promise.reject(new TypeError("offline")),
        append: () => Promise.reject(new TypeError("offline")),
      });
      yield* Effect.promise(() => offline.vault.load(stored));
      assert.deepStrictEqual(yield* offline.titles, { a: "Groceries" });
      assert.lengthOf(offline.vault.unstored(), 0);
      assert.instanceOf(yield* failure(offline.write("b", "Home")), TypeError);
      assert.deepStrictEqual(yield* offline.titles, { a: "Groceries" });
    }),
  );
});

describe("a full copy", () => {
  it.effect("takes the place of a long list of entries, for every device", () =>
    Effect.gen(function* () {
      const server = new Server();
      const [mac, phone, late] = [device(server), device(server), device(server)];
      yield* mac.write("gone", "Gone");
      yield* phone.vault.refresh;
      const since = yield* phone.documents.cursor;
      yield* mac.documents.transaction(mac.documents.remove(space, "tag", "gone"));
      for (let n = 0; n < 199; n++) {
        yield* mac.write("a", `Food ${n}`);
      }
      yield* mac.vault.compact;
      assert.lengthOf(server.entries, 1);
      assert.strictEqual(server.head, 202);
      yield* mac.vault.compact;
      assert.strictEqual(server.head, 202);
      // One that was behind jumps over what is gone, and hears of what the copy no longer has.
      yield* phone.vault.refresh;
      assert.deepStrictEqual(yield* phone.titles, { a: "Food 198" });
      const gone = yield* phone.documents.tombstonesSince(space, since);
      assert.deepStrictEqual(
        gone.map(({ id }) => id),
        ["gone"],
      );
      yield* late.vault.refresh;
      yield* late.write("b", "Home");
      yield* mac.vault.refresh;
      assert.deepStrictEqual(yield* mac.titles, { a: "Food 198", b: "Home" });
    }),
  );
});

describe("a network that fails", () => {
  it.effect("does not write a change twice when only the answer is lost", () =>
    Effect.gen(function* () {
      const server = new Server();
      const { documents, vault } = device({
        read: server.read,
        append: async (entry) => {
          await server.append(entry);
          throw new TypeError("offline");
        },
      });
      const count = documents.transaction(
        Effect.gen(function* () {
          const seen = yield* documents.get(space, "counter", "a");
          const times = typeof seen?.["times"] === "number" ? seen["times"] : 0;
          yield* documents.put(space, "counter", "a", 1, { times: times + 1 });
        }),
      );
      yield* count;
      assert.deepStrictEqual(yield* documents.get(space, "counter", "a"), { times: 1 });
      assert.strictEqual(vault.head, 1);
      assert.strictEqual(server.head, 1);
    }),
  );

  it.effect("does not cut a look for others' entries in the middle", () =>
    Effect.gen(function* () {
      const server = new Server();
      yield* device(server).write("a", "Food");
      const [asked, answer] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      let answered = false;
      const phone = device({
        append: (entry) => {
          assert.isTrue(answered, "the next step began before this one ended");
          return server.append(entry);
        },
        read: async (after) => {
          Effect.runSync(Deferred.succeed(asked, undefined));
          await Effect.runPromise(Deferred.await(answer));
          return server.read(after);
        },
      });
      const looking = yield* Effect.forkChild(phone.vault.refresh);
      yield* Deferred.await(asked);
      const stopping = yield* Effect.forkChild(Fiber.interrupt(looking));
      const writing = yield* Effect.forkChild(phone.write("b", "Home"));
      yield* Effect.sleep(5).pipe(TestClock.withLive);
      answered = true;
      yield* Deferred.succeed(answer, undefined);
      yield* Fiber.join(stopping);
      yield* Fiber.join(writing);
      assert.deepStrictEqual(yield* phone.titles, { a: "Food", b: "Home" });
      assert.strictEqual(phone.vault.head, 2);
    }),
  );
});

describe("a server that lies", () => {
  const setup = Effect.gen(function* () {
    const server = new Server();
    const mac = device(server);
    yield* mac.write("a", "1");
    yield* mac.write("a", "2");
    yield* mac.write("a", "3");
    return { server, mac, fresh: device(server) };
  });
  const lies: ReadonlyArray<readonly [string, (listing: Listing) => Listing]> = [
    ["drops an entry", ({ entries, ...rest }) => ({ ...rest, entries: entries.toSpliced(1, 1) })],
    ["swaps entries", ({ entries, ...rest }) => ({ ...rest, entries: entries.toReversed() })],
    [
      "numbers them anew",
      ({ entries, ...rest }) => ({
        ...rest,
        head: 2,
        entries: entries.slice(1).map((entry, at) => ({ ...entry, seq: at + 1, prev: "" })),
      }),
    ],
    ["hides the last one", ({ entries, ...rest }) => ({ ...rest, entries: entries.slice(0, 2) })],
    [
      "calls a change a full copy",
      ({ entries, ...rest }) => ({
        ...rest,
        entries: entries.slice(2).map((entry) => ({ ...entry, copy: true })),
      }),
    ],
  ];
  for (const [name, lie] of lies) {
    it.effect(name, () =>
      Effect.gen(function* () {
        const { fresh, server } = yield* setup;
        server.lie = lie;
        const cause = yield* failure(fresh.vault.refresh);
        assert.match(String(cause), /^(HistoryBroken|Unreadable)/);
      }),
    );
  }

  it.effect("goes back to an older state", () =>
    Effect.gen(function* () {
      const { mac, server } = yield* setup;
      server.entries = server.entries.slice(0, 1);
      assert.instanceOf(yield* failure(mac.vault.refresh), HistoryBroken);
      assert.deepStrictEqual(yield* mac.titles, { a: "3" });
    }),
  );

  it.effect("shows two devices different histories", () =>
    Effect.gen(function* () {
      const { fresh, mac, server } = yield* setup;
      yield* fresh.vault.refresh;
      const before = server.entries;
      yield* mac.write("a", "mac");
      const macs = server.entries;
      server.entries = before;
      yield* fresh.write("a", "phone");
      const phones = server.entries;
      // Each goes on in its own world, until one reads what the other wrote.
      server.entries = phones;
      yield* fresh.write("b", "phone again");
      const last = server.entries.at(-1);
      assert.isDefined(last);
      server.entries = [...macs, last];
      assert.instanceOf(yield* failure(mac.vault.refresh), HistoryBroken);
    }),
  );

  it.effect("shows a device that was away a full copy of another history", () =>
    Effect.gen(function* () {
      const { fresh, mac, server } = yield* setup;
      yield* fresh.vault.refresh;
      const before = server.entries;
      yield* mac.write("a", "mac");
      server.entries = before;
      // In the other history, several entries later, one full copy stands for all of them.
      for (let n = 0; n < 200; n++) {
        yield* fresh.write("a", `phone ${n}`);
      }
      yield* fresh.vault.compact;
      assert.lengthOf(server.entries, 1);
      assert.instanceOf(yield* failure(mac.vault.refresh), HistoryBroken);
      assert.deepStrictEqual(yield* mac.titles, { a: "mac" });
    }),
  );
});

/** The server as `send` of a rotation speaks to it. */
const take = (server: Server) => async (next: VaultKey, copy: Entry) => {
  server.epoch = next.epoch;
  return server.append(copy);
};

describe("a new epoch", () => {
  it.effect("is opened by those who get its key, and by nobody else", () =>
    Effect.gen(function* () {
      const server = new Server();
      const mac = device(server);
      yield* mac.write("a", "Food");
      const secret = randomBytes(32);
      const phone = device(server, key, async () => ({ epoch: 2, key: secret }));
      const stranger = device(server);
      yield* phone.vault.refresh;
      yield* stranger.vault.refresh;
      yield* mac.vault.rotate(secret, Effect.void, take(server));
      yield* mac.write("a", "Groceries");
      assert.deepStrictEqual(
        server.entries.map(({ epoch, seq }) => [epoch, seq]),
        [
          [2, 2],
          [2, 3],
        ],
      );
      yield* phone.vault.refresh;
      assert.deepStrictEqual(yield* phone.titles, { a: "Groceries" });
      assert.strictEqual(phone.vault.epoch, 2);

      // The key that no longer fits leaves the device what it had, and its own key.
      assert.instanceOf(yield* failure(stranger.vault.refresh), Unreadable);
      assert.deepStrictEqual(yield* stranger.titles, { a: "Food" });
      assert.strictEqual(stranger.vault.epoch, 1);
    }),
  );

  it.effect("does not begin with a change that is undone", () =>
    Effect.gen(function* () {
      const server = new Server();
      const [sent, answer] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      let offline = false;
      const mac = device({
        read: server.read,
        append: async (entry) => {
          if (offline) {
            Effect.runSync(Deferred.succeed(sent, undefined));
            await Effect.runPromise(Deferred.await(answer));
            throw new TypeError("offline");
          }
          return server.append(entry);
        },
      });
      yield* mac.write("a", "Food");
      offline = true;
      const writing = yield* Effect.forkChild(failure(mac.write("b", "Never kept")));
      yield* Deferred.await(sent);
      const secret = randomBytes(32);
      const rotating = yield* Effect.forkChild(mac.vault.rotate(secret, Effect.void, take(server)));
      yield* Deferred.succeed(answer, undefined);
      assert.instanceOf(yield* Fiber.join(writing), TypeError);
      yield* Fiber.join(rotating);
      const phone = device(server, { epoch: 2, key: secret });
      yield* phone.vault.refresh;
      assert.deepStrictEqual(yield* phone.titles, { a: "Food" });
    }),
  );
});

it.effect("an entry that is not one changes nothing", () =>
  Effect.gen(function* () {
    const server = new Server();
    const mac = device(server);
    yield* mac.write("a", "Food");
    const place = { seq: 2, epoch: 1, copy: false, prev: "" };
    const broken = yield* Effect.promise(async () => {
      const [first] = server.entries;
      assert.isDefined(first);
      const digest = await primitives().sha256(await primitives().sha256(first.data));
      const prev = toBase64(digest);
      const content = { v: 1, put: [["tag", "b", { id: "b" }]], remove: [["tag"]], tombstones: [] };
      const data = await sealJson(derive(key.key, "entries"), content, [
        "entry",
        "vault",
        1,
        2,
        false,
        prev,
      ]);
      return { ...place, prev, data };
    });
    server.entries.push(broken);
    const phone = device(server);
    assert.instanceOf(yield* failure(phone.vault.refresh), Unreadable);
    assert.deepStrictEqual(yield* phone.titles, { a: "Food" });
    assert.strictEqual(phone.vault.head, 1);
  }),
);

it.effect("opens what was once written: devices and the server hold it", () =>
  Effect.gen(function* () {
    // Made once by this code: a full copy and a change after it. What breaks this breaks every account.
    const fixed = { epoch: 1, key: new Uint8Array(32).fill(7) };
    const frames = fromFrames(fromBase64(ENTRIES)) ?? [];
    const places = [
      { seq: 3, copy: true },
      { seq: 4, copy: false },
    ];
    const entries = places.map(({ copy, seq }, at): Entry => {
      const { data, header } = frames[at] ?? assert.fail();
      const prev = PREVIOUS[at] ?? assert.fail();
      assert.deepStrictEqual(header, { seq, epoch: 1, copy, prev });
      return { seq, epoch: 1, copy, prev, data };
    });
    const { titles, vault } = device(new Server(), fixed);
    yield* Effect.promise(() => vault.load(entries));
    assert.deepStrictEqual(yield* titles, { a: "Еда", b: "Дом" });
    assert.deepStrictEqual(vault.book.copy().tombstones, [{ object: "tag", id: "gone", stamp: 5 }]);
  }),
);

const PREVIOUS = [
  "E4k4EvNBLZfORA2QG_I3MPGOaxp5e4sDv9RYZ9XIbMY",
  "ilK5yMaKZHAL7eD0w4-yR2S-sNZVdzbnPrLB5K76vto",
];
const ENTRIES =
  "AAAAVHsic2VxIjozLCJlcG9jaCI6MSwiY29weSI6dHJ1ZSwicHJldiI6IkU0azRFdk5CTFpmT1JBMlFHX0kzTVBHT2F4cDVlNHNEdjlSWVo5WEliTVkifQAABB0BnDDKKn1LD2beQXNTs2OnMgcQCG0evQwuYIbHV9DCAOptp8T7qMwWvVuoxmwHlLeS5mwE7xvHzxAqaPliEh8oymAGxK-fXxMX7qD-XLJ7LvmTaSOyv1Mv0WRyzKJhYMnUOS4JqarI9BCRcwlUUYQ67urvBbfpUlW3lOm8kh6zgAnLIyCGWy_JscIsK9B4xkjCGMgflViGBLw--cqkcehCM-ata3xWgeaxhRfhbZff8cF9NLstuHpaoTgK25Uy-FKrYmcdZ3Ub9JgQjYXUbHRvbF_zErNMIbJT2hjpYhGzg6VGsDBTMBMvgYTyCeP6G31ZTtIBkK4lfi9BrkTHKRY0UHhgGVntW8GmB6sgVdVtHK1m5dBFsUrRUzFmACNBIdFfnSZV_4obWgpLWyEpFHfYC54EX-QbDwfCeCpG0m2mMychCeFf8jQ6TqHSD4Z3Ot3brLsTGqV3AxOs1xrcSvfYjw_EFoqigPIb4NCdTSj0KYk71lJx2YX40v0GeUXVsbhBr4nWw24Sm6xg1Lj-JNBSPYcpLvNnawEdT482jnRQUeno-DCsVPvAi7JJzJjKvgX-y7bKu9bLQNkr8r68q412QXGbcMarDUeRyoQ05trEZw8YKycXogh6DgTALtBbwocyr5fUuiEgvUPezs-AqTcLi5KYQKj3W0ZCHQ5wfxGd-5YJy30mYPp9OANHN5Sd5cpAT4bZ2Dqu60sZLRIgBybl_bbHtlK55SoJr-QIDBHCaS_xs-ur_NxJYnf3ge1N28veq7ja35a19PmWhtIjuCPi1At4wPHdrUnUT2zPBidE7HwpCM3bw4musKbTSLXQvTf9P7YI1QMhHQI1vB5IcSTuNqnDEhGMZjJZO1Pbg1Y9wHMPPBVJbfzriHDjOX-SPPS2Z0qvfkzyCFdDKuhRUi6otXvJrJQ3TcEC9TTSeZ9aj0RA-tTVy6b5-OiSJxmUKrrm-EJU4DGyw3pFrVIjnX-AqkBE5BZCKT-nDS_uV4pAW4vxfZXBnNvkWQ1gSIpYKsEFyvmnUMi6TFKvj40O4aWGEosYGv-RaPoJtc5YIHTOUy5OE9VMqzSIfLJJMXhb--X7bVFU2tQr8wgJ1qlQzMr3FS7lGABKBCCWAXFmXPpNN9vMgzbcMsyu4_EpLSO_sNa110puoCw5cftbOxokjIIp9gTOFBG1b0-QXb2JgIN7T5zd_RSi_yssFRkRd3FJFz-h1V_fIWPXGc54mewPeI8HeWlkoeipFX15plyOGqjnWDOKnSM34APu-A54QJC4ROAzWPeh0d0lMH6_rMH_cqHBTLdoc5JVjEp4-5ddryE7U25RTcoQ-iT8XI_V9i7WBCijL09Q-zMXYkcQZE156RephLbgq_lTP-Li3oKT6oHBrrc2DRwtXr8q9QSeaHkAAABVeyJzZXEiOjQsImVwb2NoIjoxLCJjb3B5IjpmYWxzZSwicHJldiI6ImlsSzV5TWFLWkhBTDdlRDB3NC15UjJTLXNOWlZkemJuUHJMQjVLNzZ2dG8ifQAABB0BnshKhOP1ZRRKsvXR9bKQmOHpj5iEwbwO67uSV7kT8XWuQOv3xwUg3pstoG1scsUohT9GnLaLHAmqCT59xehhb2e4nv3uyEk_yT6isZ11EW4mgPQtdrWkONFQ8Wl_e9MpV53NPtK-_HfIMv2F6P-R6HtgshSxBcApRwFUKP3nHwhwZC56rxyh-6_bw0V0D98s7TrM1wkoOw_TOyM3tJB7OrziOHAS8JBE399tsUaEkdPPEuKkQ1P4ewd6DcxjML0zxLc0BSTaCThfexs1fcK3lfmvfeQY3bJIJ_-fKGi2f00Xz5kMXdSJuZXER4pt7rOYqQlydT_5Ah_XrXhlDBL7Jpu4kEiErzB8YmN06tJT-qwTtsrt1dTRVtlPcRc4UD5qtBlDTPVMJrkidzc_njmKpVlbob-fZo1pwXFvST9d4X4W2Y8mU_7hf2-EFfiuE0_STqRZWVrE8FMXAe6i9_DHnKa-w3jqHpVCjOkEDPX3GaXEF7PkcIeawPch8A4IsQ7R0QMSNxbVFJkJfsKHwvUsc3e_TpNlBxXczK_rMfl51mby_GzgKJ2IQ0YvQBKzthDMMMNRa2BU-Tn71EWY9A26IRav2YoxszEkPZ-O1rafaaKwvBU1mLjtcLMqLImBNxl7K_26grqcQSheax1jV8g_UvDlbMdk2WrtVluIg54jZ2zxE2jPxzr4LwPxhQ6mNIg-9mZMIpI4ce7cUPmiSuQh1p8ARrww0fYsSP5mM3Uhpqd-0IMqCOPybb1N9t1NNtb96SUI-gJLF2c8QEH_QjcM0Me9VsIxXqlwO1oDx5IfNk6xG4wiskdMG5Cp7PO3HsYFC78LYenqrWz4-ijXvcDuaiAKfpjPlrwSIS7JVknHWiGI6qMVZhiqWDjDazTLVu6FuTOjT8yh-28AIKsjIxeIBdF3v6Aw1T--zIbDwtbf6l2loFDIchY0WT6NlRqqmjxsWZnosDQr9o_JQIY-1mx83VqFXEzNI310WpdEtXpBLwF1yKcpYbItrKCZm3MHjWN0_ooyA3HRlVZVoqWUBQCOD8ZeaP33njEo4H0V9Zgh-OV-LS8xithhKK5s9NyLZlldkjV0ofYlHDk7bUXEed_-5ArEvdjjdNn_oydNMvgdJxwAz22hDCmRFpDVj_L3trCTgeetYLWVRtl55BaijG6I2MgEkok2XLRnm6hVQUVw1_9G2k1gAOHMaL3w04mevFOsL_fTcjKBd4wF0r8Vt2QUfXAUVavSeCDFQTtRVmTVPU8V3q2_5doYYfOgSOFTu2E7bZAZkpmYUbZqLDJNqgXJKey3Bn6-FAl-lEWh0jlo1UU29n96rlL3gwHulcZXzITzNO5lSkEGwiUWkcyrTIEX-PHknMorKUig3xfHoTSVisogsFr1hR7yDXVcfAA";
