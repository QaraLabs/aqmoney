import { DatabaseSync } from "node:sqlite";

import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import * as Copy from "../persistence/copy.ts";
import { dbFlag, withDatabase } from "./config.ts";

export class WorkerCopyFailed extends Schema.TaggedError<WorkerCopyFailed>()("WorkerCopyFailed", {
  reason: Schema.String,
}) {
  override get message(): string {
    return this.reason;
  }
}

const url = Flag.String("url").pipe(
  Flag.withDescription("The Worker's address, while it runs src/maintenance.ts."),
);
const replace = Flag.Boolean("replace").pipe(
  Flag.withDescription("Replace a database that already has users."),
  Flag.withDefault(false),
);

const decode = Schema.decodeUnknownSync(Copy.Copy);

const send = Effect.fnUntraced(function* (address: URL, method: string, body?: string) {
  const token = yield* Config.Redacted("AQMONEY_MAINTENANCE_TOKEN");
  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(address, {
        method,
        headers: { authorization: `Bearer ${Redacted.value(token)}` },
        body: body ?? null,
      }),
    catch: () => new WorkerCopyFailed({ reason: "The Worker did not answer" }),
  });
  if (response.status === 409) {
    return yield* new WorkerCopyFailed({
      reason: "The Worker's database has users already; pass --replace to overwrite them",
    });
  }
  if (!response.ok) {
    return yield* new WorkerCopyFailed({ reason: `The Worker answered ${response.status}` });
  }
  return response;
});

const copyFrom = (response: Response) =>
  Effect.tryPromise({
    try: async () => decode(await response.json()),
    catch: () => new WorkerCopyFailed({ reason: "The Worker's answer is not a copy" }),
  });

const isMismatch = Schema.is(Copy.CopyMismatch);

const withFile = <A>(db: string, work: (file: DatabaseSync, run: Copy.Run) => A) =>
  Effect.try({
    try: () => {
      const file = new DatabaseSync(db);
      try {
        return work(file, (statement, ...values) => file.prepare(statement).all(...values));
      } finally {
        file.close();
      }
    },
    catch: (cause) =>
      new WorkerCopyFailed({
        reason: isMismatch(cause) ? cause.message : "The file could not be used",
      }),
  });

const report = (verb: string, copy: Copy.Copy) =>
  Console.log(
    `${verb} ${Object.values(copy).reduce((sum, table) => sum + table.rows.length, 0)} rows of ${Object.keys(copy).length} tables; both sides are the same.`,
  );

const same = Effect.fnUntraced(function* (from: Copy.Copy, to: Copy.Copy) {
  if (JSON.stringify(from) !== JSON.stringify(to)) {
    return yield* new WorkerCopyFailed({ reason: "The copy differs from what was sent" });
  }
});

const loadCommand = Command.make("load", { db: dbFlag, url, replace }, ({ db, url, replace }) =>
  Effect.gen(function* () {
    const copy = yield* withFile(db, (_, run) => Copy.read(run));
    const address = new URL(`/copy?replace=${replace}`, url);
    const loaded = yield* copyFrom(yield* send(address, "PUT", JSON.stringify(copy)));
    yield* same(copy, loaded);
    yield* report("Loaded", loaded);
  }).pipe(withDatabase(db)),
).pipe(Command.withDescription("Copy a SQLite file into the Worker, replacing what it holds."));

const dumpCommand = Command.make("dump", { db: dbFlag, url, replace }, ({ db, url, replace }) =>
  Effect.gen(function* () {
    const copy = yield* copyFrom(yield* send(new URL("/copy", url), "GET"));
    const written = yield* withFile(db, (file, run) => {
      if (!replace && run('SELECT 1 FROM "user" LIMIT 1').length > 0) {
        return undefined;
      }
      file.exec("BEGIN IMMEDIATE");
      Copy.write(run, copy);
      file.exec("COMMIT");
      return Copy.read(run);
    });
    if (written === undefined) {
      return yield* new WorkerCopyFailed({
        reason: "The file has users already; pass --replace to overwrite them",
      });
    }
    yield* same(copy, written);
    yield* report("Dumped", written);
  }).pipe(withDatabase(db)),
).pipe(Command.withDescription("Copy the Worker's database into a SQLite file."));

const restoreCommand = Command.make(
  "restore",
  {
    url,
    at: Flag.String("at").pipe(
      Flag.withDescription("The time to go back to, such as 2026-12-30T10:00:00Z; up to 30 days."),
    ),
  },
  ({ url, at }) =>
    Effect.gen(function* () {
      const time = DateTime.make(at);
      if (time._tag === "None") {
        return yield* new WorkerCopyFailed({ reason: "--at is not a time" });
      }
      const address = new URL(`/restore?at=${DateTime.toEpochMillis(time.value)}`, url);
      yield* send(address, "POST");
      yield* Console.log(`The database goes back to ${DateTime.formatIso(time.value)}.`);
    }),
).pipe(Command.withDescription("Return the Worker's database to an earlier time."));

export const workerCommand = Command.make("worker").pipe(
  Command.withDescription("Move, copy or restore the database of the Cloudflare Worker."),
  Command.withSubcommands([loadCommand, dumpCommand, restoreCommand]),
);
