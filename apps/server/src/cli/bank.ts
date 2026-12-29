import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import { Command, Flag, Prompt } from "effect/cli";

import * as Auth from "../auth/Auth.ts";
import * as Banks from "../banks/Banks.ts";
import { isSecret } from "../banks/manifest.ts";
import * as Users from "../users/Users.ts";
import { dbFlag, withBankAdmin } from "./config.ts";

/** A password was given as a flag, which the process list shows. */
export class SecretInFlag extends Schema.TaggedError<SecretInFlag>()("SecretInFlag", {
  key: Schema.String,
}) {
  override get message(): string {
    return `Leave ${this.key} out of --pref: it is asked for`;
  }
}

/** A setting the plugin requires was neither given nor answered. */
export class PreferenceMissing extends Schema.TaggedError<PreferenceMissing>()(
  "PreferenceMissing",
  { key: Schema.String },
) {
  override get message(): string {
    return `No value for ${this.key}: answer the prompt or send it as a line of standard input`;
  }
}

const email = Flag.String("email").pipe(
  Flag.withDescription("The user the bank is connected for."),
);
const connection = Flag.String("id").pipe(
  Flag.withDescription("The connection, as `list` shows it."),
);

/** The ZenMoney user of an email, made now if the person has not synced yet. */
const userOf = Effect.fnUntraced(function* (email: string) {
  const auth = yield* Auth.Auth;
  const users = yield* Users.Users;
  // A member's bank connections are their main user's (sync/access.ts).
  return (yield* users.ensure(yield* auth.userByEmail(email))).space;
});

/**
 * Asks the person at the terminal, a secret without echo. Without a terminal the answers are the
 * lines of standard input, in the order they are asked for. Undefined when there is no answer.
 */
const asking = Effect.gen(function* () {
  const stdio = yield* Stdio.Stdio;
  const environment = yield* Effect.context<Prompt.Environment>();
  const terminal = yield* stdio.stdinIsTerminal;
  let lines: Array<string> | undefined;
  return Effect.fnUntraced(function* (message: string, secret = false) {
    if (terminal) {
      const prompt = secret
        ? Prompt.map(Prompt.Password({ message }), Redacted.value)
        : Prompt.String({ message });
      return yield* Prompt.run(prompt).pipe(
        Effect.provide(environment),
        Effect.catch(() => Effect.succeed(undefined)),
      );
    }
    lines ??= yield* stdio.stdin.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.runCollect,
      Effect.catch(() => Effect.succeed([])),
    );
    return lines.shift();
  });
});

const pluginsCommand = Command.make(
  "plugins",
  {
    db: dbFlag,
    check: Flag.Boolean("check").pipe(
      Flag.withDescription(
        "Load every plugin, running none: which still work after ZenPlugins was updated.",
      ),
      Flag.withDefault(false),
    ),
  },
  ({ db, check }) =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      for (const plugin of yield* banks.plugins) {
        const required = (plugin.preferences ?? []).filter((field) => field.required);
        const line = `${plugin.id}\t${required.map((field) => field.key).join(",")}`;
        if (!check) {
          yield* Console.log(line);
          continue;
        }
        const state = yield* banks.check(plugin.id).pipe(
          Effect.as("ok"),
          Effect.catchTags({
            // The class of the error: its words can come from anywhere in the plugin.
            PluginFailed: ({ kind }) => Effect.succeed(`failed: ${kind}`),
            HostFailed: ({ reason }) => Effect.succeed(`failed: ${reason}`),
            UnknownPlugin: () => Effect.succeed("failed: gone"),
          }),
        );
        yield* Console.log(`${line}\t${state}`);
      }
    }).pipe(withBankAdmin(db)),
).pipe(Command.withDescription("List the bank plugins with the settings each requires."));

const connectCommand = Command.make(
  "connect",
  {
    db: dbFlag,
    email,
    plugin: Flag.String("plugin").pipe(
      Flag.withDescription("The plugin's id, as `plugins` shows it."),
    ),
    preferences: Flag.KeyValuePair("pref").pipe(
      Flag.withDescription("A setting of the plugin, key=value; repeat for more. Not a password."),
      Flag.withDefault({}),
    ),
  },
  ({ db, email, plugin: id, preferences }) =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      const user = yield* userOf(email);
      const plugin = (yield* banks.plugins).find((candidate) => candidate.id === id);
      if (plugin === undefined) {
        return yield* new Banks.UnknownPlugin({ plugin: id });
      }
      const ask = yield* asking;
      const settings = new Map(Object.entries(preferences));
      for (const field of plugin.preferences ?? []) {
        const secret = isSecret(field);
        if (secret && settings.has(field.key)) {
          return yield* new SecretInFlag({ key: field.key });
        }
        // What the form leaves optional or fills in itself is not asked.
        if (settings.has(field.key) || !field.required || field.default !== "") {
          continue;
        }
        const answer = yield* ask(`${field.title || field.key} (${field.key})`, secret);
        if (answer === undefined) {
          return yield* new PreferenceMissing({ key: field.key });
        }
        settings.set(field.key, answer);
      }
      const created = yield* banks.connect(user, plugin.id, Object.fromEntries(settings));
      yield* Console.log(created.id);
    }).pipe(withBankAdmin(db)),
).pipe(
  Command.withDescription(
    "Connect a bank for a user and print the connection's id. Required settings that are not given are asked for; passwords always are.",
  ),
);

const listCommand = Command.make("list", { db: dbFlag, email }, ({ db, email }) =>
  Effect.gen(function* () {
    const banks = yield* Banks.Banks;
    for (const { id, lastSync, plugin } of yield* banks.connections(yield* userOf(email))) {
      const last = lastSync === null ? "never" : new Date(lastSync * 1000).toISOString();
      yield* Console.log(`${id}\t${plugin}\tlast sync ${last}`);
    }
  }).pipe(withBankAdmin(db)),
).pipe(Command.withDescription("List a user's bank connections."));

const syncCommand = Command.make(
  "sync",
  { db: dbFlag, email, id: connection },
  ({ db, email, id }) =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      const ask = yield* asking;
      const fs = yield* FileSystem.FileSystem;
      /** The statements at the typed paths, as the plugin host takes them. */
      const files = Effect.fnUntraced(function* () {
        const paths = yield* ask("Statement files (PDF), separated by commas");
        const read = Effect.forEach(paths?.split(",") ?? [], (path) =>
          Effect.map(fs.readFile(path.trim()), (bytes) => Buffer.from(bytes).toString("base64")),
        );
        return JSON.stringify(yield* read.pipe(Effect.orDie));
      });
      const summary = yield* banks
        .sync(yield* userOf(email), id, {
          ask: ({ inputType, message }) =>
            inputType === "files" ? files() : Effect.map(ask(message), (answer) => answer ?? null),
          alert: (message) => Console.error(message),
        })
        .pipe(
          // The plugin's own words, for the person at the terminal; the error itself names
          // only the class.
          Effect.tapError((error) =>
            error._tag === "PluginFailed" ? Console.error(error.detail) : Effect.void,
          ),
        );
      yield* Console.log(
        `accounts: ${summary.accountsCreated} new, ${summary.accountsMatched} matched; ` +
          `transactions: ${summary.transactionsCreated} new, ${summary.transactionsUpdated} updated, ` +
          `${summary.duplicates} duplicates, ${summary.skipped} skipped`,
      );
    }).pipe(withBankAdmin(db)),
).pipe(
  Command.withDescription(
    "Sync a connection now. What the bank asks for, such as an SMS code, is asked here.",
  ),
);

const deleteCommand = Command.make(
  "delete",
  { db: dbFlag, email, id: connection },
  ({ db, email, id }) =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      yield* banks.disconnect(yield* userOf(email), id);
      yield* Console.log(`Deleted the connection ${id}.`);
    }).pipe(withBankAdmin(db)),
).pipe(
  Command.withDescription("Delete a connection with its credentials. What it imported stays."),
);

export const bankCommand = Command.make("bank").pipe(
  Command.withDescription("Bank sync: connect banks through ZenPlugins and import from them."),
  Command.withSubcommands([
    pluginsCommand,
    connectCommand,
    listCommand,
    syncCommand,
    deleteCommand,
  ]),
);
