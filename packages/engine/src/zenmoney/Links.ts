import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Documents from "../sync/Documents.ts";
import { key } from "./mirror.ts";

const Link = Schema.Struct({ cursor: Schema.Number, zenmoneyUser: Schema.Number });
export type Link = typeof Link.Type;

const Synced = Schema.Struct({ kind: Schema.String, id: Schema.String, hash: Schema.String });
export type Synced = typeof Synced.Type;

// What each side computes for itself: leaving them out, a recomputation is not taken for an edit.
const ignored = new Set(["changed", "balance", "user"]);

// These immutable rows live inside the sealed vault. A non-cryptographic fingerprint
// using both 32-bit halves of cyrb53 keeps change detection cheap on Hermes, especially across repeated syncs.
const hashes = new WeakMap<Documents.Row, string>();
export const hash = (row: Documents.Row): string => {
  const cached = hashes.get(row);
  if (cached !== undefined) {
    return cached;
  }
  // Entity fields are scalars or arrays of scalars.
  const json = JSON.stringify(
    row,
    Object.keys(row)
      .filter((name) => !ignored.has(name))
      .sort(),
  );
  let a = 0xde_ad_be_ef;
  let b = 0x41_c6_ce_57;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    a = Math.imul(a ^ code, 2_654_435_761);
    b = Math.imul(b ^ code, 1_597_334_677);
  }
  a = Math.imul(a ^ (a >>> 16), 2_246_822_507) ^ Math.imul(b ^ (b >>> 13), 3_266_489_909);
  b = Math.imul(b ^ (b >>> 16), 2_246_822_507) ^ Math.imul(a ^ (a >>> 13), 3_266_489_909);
  const result = (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
  hashes.set(row, result);
  return result;
};

export class Links extends Context.Service<
  Links,
  {
    /** The user's link; undefined for an account that was not imported from ZenMoney. */
    readonly link: (space: number) => Effect.Effect<Link | undefined>;
    readonly setLink: (space: number, link: Link) => Effect.Effect<void>;
    readonly synced: (space: number) => Effect.Effect<ReadonlyArray<Synced>>;
    /** Records an object as in step under this hash of our document. */
    readonly mark: (space: number, kind: string, id: string, hash: string) => Effect.Effect<void>;
    /** Records many objects, skipping rows whose hash did not change. */
    readonly markMany: (space: number, entries: ReadonlyArray<Synced>) => Effect.Effect<void>;
    /** Forgets an object: one of the sides no longer has it. */
    readonly clear: (space: number, kind: string, id: string) => Effect.Effect<void>;
    /** Forgets many objects. */
    readonly clearMany: (
      space: number,
      entries: ReadonlyArray<{ readonly kind: string; readonly id: string }>,
    ) => Effect.Effect<void>;
  }
>()("aqmoney/engine/zenmoney/Links") {}

const make = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const mark = Effect.fnUntraced(function* (space: number, kind: string, id: string, hash: string) {
    const at = key(kind, id);
    const before = yield* documents.get(space, "zenmoneySynced", at);
    if (before?.["hash"] !== hash) {
      yield* documents.put(space, "zenmoneySynced", at, 0, { kind, id, hash });
    }
  });
  const clear = (space: number, kind: string, id: string) =>
    documents.remove(space, "zenmoneySynced", key(kind, id));
  const decodeLink = Schema.decodeUnknownSync(Link);
  const decodeSynced = Schema.decodeUnknownSync(Synced);
  return Links.of({
    link: (space) =>
      Effect.map(documents.get(space, "zenmoneyLink", "link"), (row) =>
        row === undefined ? undefined : decodeLink(row),
      ),
    setLink: (space, link) => documents.put(space, "zenmoneyLink", "link", 0, link),
    synced: (space) =>
      Effect.map(documents.ofKinds(space, ["zenmoneySynced"]), (rows) =>
        rows.map(({ row }) => decodeSynced(row)),
      ),
    mark,
    clear,
    markMany: (space, entries) =>
      Effect.forEach(entries, ({ kind, id, hash }) => mark(space, kind, id, hash), {
        discard: true,
      }),
    clearMany: (space, entries) =>
      Effect.forEach(entries, ({ kind, id }) => clear(space, kind, id), { discard: true }),
  });
});

export const layer = Layer.effect(Links, make);
