import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import * as Links from "./Links.ts";
import { instrumentCodes, key, mapInstruments, refused, seconds, synced } from "./mirror.ts";
import type { InvalidZenMoneyData, SyncedKind } from "./mirror.ts";
import * as ZenMoneyClient from "./ZenMoneyClient.ts";

/** The account was not imported from ZenMoney, so there is nothing to keep it in step with. */
export class NotLinked extends Schema.TaggedError<NotLinked>()("NotLinked", {}) {
  override get message(): string {
    return "The account is not linked to a ZenMoney account";
  }
}

export type Counts = Record<SyncedKind | "deletion", number>;

/** What a run did or, for a dry run, would do. */
export interface Report {
  readonly dryRun: boolean;
  /** Objects written here from ZenMoney, and deletions applied here. */
  readonly pulled: Counts;
  /** Objects sent to ZenMoney, and deletions sent. */
  readonly pushed: Counts;
  /** Objects left out: a currency one side lacks, or an account neither side has. */
  readonly skipped: number;
}

const zero = (): Counts => ({
  account: 0,
  tag: 0,
  merchant: 0,
  reminder: 0,
  reminderMarker: 0,
  transaction: 0,
  deletion: 0,
});

/** Objects per request to ZenMoney. Its limit is not known. */
const chunkSize = 300;

/** Whether a transaction, reminder or marker points at an account neither side has. */
const accountMissing = (object: Json.Members, accounts: ReadonlySet<string>): boolean =>
  [object["incomeAccount"], object["outcomeAccount"]].some(
    (account) => typeof account === "string" && !accounts.has(account),
  );

/**
 * Two-way sync between an account here and the ZenMoney account it was imported from. None of it
 * is ZenMoney's behaviour: the choices are listed in docs/protocol/unknowns.md.
 */
export class Synchronizer extends Context.Service<
  Synchronizer,
  {
    /**
     * One run: asks ZenMoney for what changed since the last run, finds what changed here (a
     * document whose hash differs from the one of the last run), settles the objects both sides
     * changed (the newer `changed` wins, a deletion beats an edit), writes ZenMoney's changes
     * here and sends ours. A dry run writes nothing anywhere. The token is used for the requests
     * of this run.
     */
    readonly synchronize: (
      space: number,
      token: Redacted.Redacted<string>,
      dryRun: boolean,
    ) => Effect.Effect<
      Report,
      | NotLinked
      | InvalidZenMoneyData
      | ZenMoneyClient.TokenRejected
      | ZenMoneyClient.ZenMoneyRejected
      | ZenMoneyClient.ZenMoneyUnavailable
      | DatabaseError
    >;
  }
>()("aqmoney/server/zenmoney/Synchronizer") {}

const make = Effect.gen(function* () {
  const client = yield* ZenMoneyClient.ZenMoneyClient;
  const dictionary = yield* Dictionary.Dictionary;
  const documents = yield* Documents.Documents;
  const links = yield* Links.Links;
  const sync = yield* Sync.Sync;

  /** Our documents of the synced entities by key, with their properties and hash. */
  const read = Effect.fnUntraced(function* (space: number) {
    const stored = yield* documents.ofKinds(space, synced);
    return new Map(
      stored.map((document) => {
        const object = Json.parse(document.data);
        return [
          key(document.kind, document.id),
          {
            ...document,
            object: Json.isMembers(object) ? object : {},
            hash: Links.hashObject(object),
          },
        ];
      }),
    );
  });

  return Synchronizer.of({
    synchronize: Effect.fn("Synchronizer.synchronize")(function* (space, token, dryRun) {
      const link = yield* links.link(space);
      if (link === undefined) {
        return yield* new NotLinked();
      }
      const pull = yield* client.diff(token, {
        currentClientTimestamp: yield* seconds,
        serverTimestamp: link.cursor,
        forceFetch: ["instrument"], // the whole list, to match currencies by code
      });
      const user = link.zenmoneyUser;

      const theirCodes = instrumentCodes(pull);
      const theirIds = new Map([...theirCodes].map(([id, code]) => [code, id]));
      const ourIds = yield* dictionary.instrumentIds;
      const ourCodes = new Map([...ourIds].map(([code, id]) => [id, code]));
      const toOurs = (id: number) => ourIds.get(theirCodes.get(id) ?? "");
      const toTheirs = (id: number) => theirIds.get(ourCodes.get(id) ?? "");

      // One transaction from reading our side to writing it: no client's push comes in between.
      const plan = yield* documents.transaction(
        Effect.gen(function* () {
          const now = yield* seconds;
          const ours = yield* read(space);
          const inStep = new Map(
            (yield* links.synced(space)).map((row) => [key(row.kind, row.id), row]),
          );
          const modified = (at: string, hash: string) => inStep.get(at)?.hash !== hash;
          const report = { dryRun, pulled: zero(), pushed: zero(), skipped: 0 };

          // ZenMoney -> here
          const incoming = new Map<SyncedKind, Array<Json.Members>>();
          const removals: Array<{ readonly object: string; readonly id: string }> = [];
          const applied = new Set<string>();
          const accounts = new Set(
            [...ours.values()].flatMap(({ id, kind }) => (kind === "account" ? [id] : [])),
          );
          for (const account of pull.account ?? []) {
            accounts.add(Json.label(account["id"]));
          }
          for (const kind of synced) {
            for (const theirs of pull[kind] ?? []) {
              const id = Json.label(theirs["id"]);
              const at = key(kind, id);
              const mine = ours.get(at);
              if (theirs["deleted"] === true) {
                if (mine !== undefined && mine.object["deleted"] !== true) {
                  removals.push({ object: kind, id });
                }
                continue;
              }
              // Deleted here: a deletion beats an edit, and it goes to ZenMoney below.
              if (mine?.object["deleted"] === true) {
                continue;
              }
              const mapped = mapInstruments(theirs, toOurs);
              if (mapped.missing.length > 0 || accountMissing(theirs, accounts)) {
                report.skipped++;
                if (kind === "account") {
                  accounts.delete(id);
                } // what points at it is skipped too
                continue;
              }
              // Changed on both sides: the newer wins, the clocks taken as equal.
              if (
                mine !== undefined &&
                modified(at, mine.hash) &&
                mine.changed > (Json.integer(theirs["changed"]) ?? 0)
              ) {
                continue;
              }
              applied.add(at);
              const written = incoming.get(kind) ?? [];
              // A push is strict: the write is based on the present.
              written.push({ ...mapped.object, changed: now });
              incoming.set(kind, written);
              report.pulled[kind]++;
            }
          }
          const gone = new Set(removals.map(({ id, object }) => key(object, id)));
          for (const tombstone of pull.deletion ?? []) {
            const object = Json.label(tombstone["object"]);
            const id = Json.label(tombstone["id"]);
            const at = key(object, id);
            const mine = ours.get(at);
            // A transaction deleted here already is ZenMoney echoing our own deletion.
            if (mine !== undefined && mine.object["deleted"] !== true && !gone.has(at)) {
              removals.push({ object, id });
              gone.add(at);
            }
          }
          report.pulled.deletion = removals.length;

          // here -> ZenMoney
          const outgoing: Array<{
            readonly kind: SyncedKind;
            readonly id: string;
            readonly changed: number;
            readonly hash: string;
            readonly object: Json.Members;
          }> = [];
          // `kept`: a transaction deleted here, which stays as a document.
          const deletions: Array<{
            readonly object: string;
            readonly id: string;
            readonly kept?: true;
          }> = [];
          for (const kind of synced) {
            for (const [at, mine] of ours) {
              if (
                mine.kind !== kind ||
                applied.has(at) ||
                gone.has(at) ||
                !modified(at, mine.hash)
              ) {
                continue;
              }
              // Sent even when it was never in step: deleted before a run saw it, it may still be
              // in ZenMoney, and a deletion of an id ZenMoney lacks is accepted (probe 208).
              if (mine.object["deleted"] === true) {
                deletions.push({ object: kind, id: mine.id, kept: true });
                continue;
              }
              const mapped = mapInstruments(mine.object, toTheirs);
              if (mapped.missing.length > 0) {
                report.skipped++;
                continue;
              }
              outgoing.push({ ...mine, kind, object: { ...mapped.object, user } });
              report.pushed[kind]++;
            }
          }
          // Objects deleted here that ZenMoney still has; a deleted transaction is handled above.
          for (const [at, row] of inStep) {
            if (ours.has(at) || gone.has(at) || row.kind === "transaction") {
              continue;
            }
            deletions.push({ object: row.kind, id: row.id });
          }
          report.pushed.deletion = deletions.length;

          if (!dryRun) {
            if (applied.size > 0 || removals.length > 0) {
              yield* sync
                .push(
                  space,
                  { ...Object.fromEntries(incoming), deletion: removals },
                  { mirror: true },
                )
                .pipe(refused);
              // Whatever this push changed in an object that was in step (a deleted tag leaves
              // its transactions, a deleted account takes its own along) is part of ZenMoney's
              // change, not an edit made here. Skip objects whose stored JSON did not change, so
              // syncing one row never rewrites or rehashes the whole account.
              const afterRows = yield* documents.ofKinds(space, synced);
              const afterKeys = new Set<string>();
              const toMark: Array<Links.Synced> = [];
              for (const document of afterRows) {
                const at = key(document.kind, document.id);
                afterKeys.add(at);
                const mine = ours.get(at);
                if (
                  gone.has(at) ||
                  (!applied.has(at) && (mine === undefined || modified(at, mine.hash)))
                ) {
                  continue;
                }
                const nextHash =
                  mine !== undefined && document.data === mine.data
                    ? mine.hash
                    : Links.hash(document.data);
                if (inStep.get(at)?.hash !== nextHash) {
                  toMark.push({ kind: document.kind, id: document.id, hash: nextHash });
                }
              }
              yield* links.markMany(space, toMark);
              const toClear: Array<{ readonly kind: string; readonly id: string }> = [];
              for (const [at, mine] of ours) {
                if ((gone.has(at) || !afterKeys.has(at)) && inStep.has(at)) {
                  toClear.push({ kind: mine.kind, id: mine.id });
                }
              }
              yield* links.clearMany(space, toClear);
            }
            yield* links.setLink(space, { cursor: pull.serverTimestamp, zenmoneyUser: user });
          }
          return { now, report, outgoing, deletions };
        }),
      );
      if (dryRun) {
        return plan.report;
      }

      // What ZenMoney accepted is marked as it goes, so the next run picks up after a failure
      // half-way.
      for (const chunk of Arr.chunksOf(plan.outgoing, chunkSize)) {
        yield* client.diff(token, {
          currentClientTimestamp: Math.max(plan.now, ...chunk.map(({ changed }) => changed)),
          serverTimestamp: pull.serverTimestamp,
          ...Object.fromEntries(
            [...Map.groupBy(chunk, ({ kind }) => kind)].map(([kind, sent]) => [
              kind,
              sent.map(({ object }) => object),
            ]),
          ),
        });
        yield* documents.transaction(
          links.markMany(
            space,
            chunk.map(({ hash, id, kind }) => ({ kind, id, hash })),
          ),
        );
      }
      if (plan.deletions.length > 0) {
        yield* client.diff(token, {
          currentClientTimestamp: plan.now,
          serverTimestamp: pull.serverTimestamp,
          deletion: plan.deletions.map(({ object, id }) => ({ object, id, user, stamp: plan.now })),
        });
        // A deleted transaction is kept in step as deleted, so the next run does not send it again.
        // Its hash is read now: this run's pull may have changed it (a tag ZenMoney deleted).
        yield* documents.transaction(
          Effect.forEach(
            plan.deletions,
            ({ id, object, kept }) =>
              Effect.gen(function* () {
                const data = kept ? yield* documents.get(space, object, id) : undefined;
                yield* data === undefined
                  ? links.clear(space, object, id)
                  : links.mark(space, object, id, Links.hash(data));
              }),
            { discard: true },
          ),
        );
      }
      return plan.report;
    }),
  });
});

export const layer = Layer.effect(Synchronizer, make);
