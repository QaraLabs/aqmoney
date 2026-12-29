import { createRequire } from "node:module";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerConfig from "../config.ts";
import * as Json from "../json/Json.ts";
import { Message } from "./protocol.ts";
import type { Output } from "./protocol.ts";

/**
 * The plugin reported a failure. `kind` is the class of ZenPlugins' error
 * (InvalidLoginOrPasswordError, InvalidOtpCodeError, TemporaryError); `fatal` means the
 * connection's settings must be fixed. `detail` is the plugin's own words for the user: they are
 * shown to the user and never logged.
 */
export class PluginFailed extends Schema.TaggedError<PluginFailed>()("PluginFailed", {
  kind: Schema.String,
  detail: Schema.String,
  fatal: Schema.Boolean,
}) {
  override get message(): string {
    return `The plugin failed with ${this.kind}`;
  }
}

/** The host could not run the plugin, or did not answer as the protocol says. */
export class HostFailed extends Schema.TaggedError<HostFailed>()("HostFailed", {
  /**
   * `dependencies`: there is no esbuild for this platform; `bundle`: the plugin could not be
   * bundled, as when ZenPlugins' own dependencies are not installed; `start`: the host did not start; `protocol`: a line that is not the protocol's;
   * `exit`: the host ended without a result.
   */
  reason: Schema.Literals(["dependencies", "bundle", "start", "protocol", "exit"]),
}) {
  override get message(): string {
    return `The plugin host failed: ${this.reason}`;
  }
}

/** What a plugin asks the user with `ZenMoney.readLine`: an SMS code, a captcha. */
export interface Prompt {
  readonly id: number;
  readonly message: string;
  /** Android's input type, such as "number". */
  readonly inputType: string;
  /** Base64. */
  readonly image?: string;
}

/** One run of a bank plugin. */
export interface Scrape {
  /** The plugin's module (`Catalog`). */
  readonly entry: string;
  readonly preferences: Json.Members;
  /** The plugin's data of the connection, as JSON text. */
  readonly data: string;
  readonly fromDate: Date;
  readonly isFirstRun: boolean;
  readonly deviceId: string;
}

/** What connects a running plugin to its user and its connection. */
export interface Handlers<E> {
  /** The user's answer; null for none, which is what the plugin then reads. */
  readonly ask: (prompt: Prompt) => Effect.Effect<string | null>;
  readonly alert: (message: string) => Effect.Effect<void>;
  /**
   * Keeps the plugin's data, as JSON text: when the plugin saves it and when the run ends, on a
   * failure too, because a session obtained before the failure is still good.
   */
  readonly save: (data: string) => Effect.Effect<void, E>;
}

/** A receipt fetcher of the checkout: its two modules. */
export interface Fetcher {
  readonly name: string;
  readonly manifest: string;
  readonly entry: string;
}

/** What the fetchers said of a code. */
export interface ReceiptAnswer {
  /** `found`, `notFound`, `pending`, or `notApplicable` when no fetcher takes the code. */
  readonly status: string;
  /** ZenPlugins' receipt (src/types/receiptFetcher.ts), when found. */
  readonly receipt: unknown;
}

/**
 * Runs ZenPlugins code, each job in a process of its own (host.ts): the plugin sees the network
 * and what the job hands it, and neither the database, the files, nor the server's environment.
 * Nothing here limits how long a job runs; the caller does.
 */
export class PluginHost extends Context.Service<
  PluginHost,
  {
    readonly scrape: <E>(
      scrape: Scrape,
      handlers: Handlers<E>,
    ) => Effect.Effect<Output, PluginFailed | HostFailed | E>;
    /** Loads a bank plugin and runs nothing of it: whether it still works with this host. */
    readonly check: (entry: string) => Effect.Effect<void, PluginFailed | HostFailed>;
    /** Asks, in turn, the fetchers whose manifest takes the code. Nobody is asked anything. */
    readonly receipt: (
      code: string,
      fetchers: ReadonlyArray<Fetcher>,
    ) => Effect.Effect<ReceiptAnswer, PluginFailed | HostFailed>;
  }
>()("aqmoney/server/banks/PluginHost") {}

// All a child gets of the server's environment. Not AQMONEY_*: those are the server's secrets.
const inherited = [
  "PATH",
  "HOME",
  "TMPDIR",
  "TZ",
  "LANG",
  "LC_ALL",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
];

const decodeMessage = Schema.decodeUnknownEffect(Message);

const failed = (reason: HostFailed["reason"]) => () => new HostFailed({ reason });

/** Where a module is, as a file sees it; undefined when it is not installed. */
const resolve = (from: string, module: string): string | undefined => {
  try {
    return createRequire(from).resolve(module);
  } catch {
    return undefined;
  }
};

const pluginFailed = ({ error }: Extract<Message, { type: "error" }>) =>
  new PluginFailed({ kind: error.name, detail: error.message, fatal: error.fatal });

const isAnswer = <T extends Message["type"]>(
  type: T,
  value: Message,
): value is Extract<Message, { type: T }> => value.type === type;

const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const { zenPlugins } = yield* ServerConfig.ServerConfig;

  const env = Object.fromEntries(
    inherited.flatMap((name) => {
      const value = process.env[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );

  const hostFile = path.join(import.meta.dirname, "host.ts");
  const hostArguments = [
    // The host may read its own source and nothing else, write nothing and start nothing.
    "--permission",
    `--allow-fs-read=${hostFile}`,
    // Node 25 put the network under the permission model too.
    ...(process.allowedNodeEnvironmentFlags.has("--allow-net") ? ["--allow-net"] : []),
    hostFile,
  ];

  // The server's own esbuild, run as a program: no code of the checkout runs in or beside the
  // server to bundle a plugin.
  const esbuild = resolve(import.meta.filename, "esbuild/package.json");
  const binary =
    esbuild === undefined
      ? undefined
      : resolve(esbuild, `@esbuild/${process.platform}-${process.arch}/bin/esbuild`);

  /**
   * One CommonJS text of the modules and everything they import, each behind a function of its
   * name that loads it (the top of host.ts).
   */
  const bundle = Effect.fnUntraced(function* (modules: { readonly [name: string]: string }) {
    if (binary === undefined) {
      return yield* new HostFailed({ reason: "dependencies" });
    }
    const checkout = path.join(zenPlugins, "package.json");
    const all = {
      ...modules,
      errors: path.join(zenPlugins, "src", "errors.js"),
      // The cookie jar behind ZenMoney.setCookie and fetch, when the checkout has it.
      ...(resolve(checkout, "tough-cookie") !== undefined &&
        resolve(checkout, "fetch-cookie") !== undefined && {
          tough: "tough-cookie",
          fetchCookie: "fetch-cookie",
        }),
    };
    const source = `module.exports = {${Object.entries(all)
      .map(([name, file]) => `${JSON.stringify(name)}: () => require(${JSON.stringify(file)})`)
      .join(",")}};`;
    return yield* Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          binary,
          [
            "--bundle",
            "--platform=node",
            "--format=cjs",
            "--target=node24",
            "--log-level=silent",
            // An error is reported by the name of its class.
            "--keep-names",
            // What ZenPlugins' own build loads this way.
            "--loader:.xml=text",
            "--loader:.html=text",
            "--loader:.htm=text",
            "--loader:.wasm=binary",
          ],
          {
            // Bare module names in the source above resolve from here.
            cwd: zenPlugins,
            env,
            extendEnv: false,
            stdin: Stream.encodeText(Stream.make(source)),
            stderr: "ignore",
          },
        ),
      );
      const text = yield* Stream.mkString(Stream.decodeText(handle.stdout));
      return (yield* handle.exitCode) === ChildProcessSpawner.ExitCode(0) && text !== ""
        ? text
        : yield* new HostFailed({ reason: "bundle" });
    }).pipe(
      Effect.scoped,
      Effect.catchTag("PlatformError", () => Effect.fail(failed("bundle")())),
    );
  });

  /**
   * Starts the host on a job. `messages` are its lines until it ends; `send` writes it one. The
   * process is killed when the scope closes.
   */
  const start = Effect.fnUntraced(function* (
    modules: { readonly [name: string]: string },
    job: Json.Members,
  ) {
    const code = yield* bundle(modules);
    const lines = yield* Queue.unbounded<string>();
    const handle = yield* spawner
      .spawn(
        ChildProcess.make(process.execPath, hostArguments, {
          env,
          extendEnv: false,
          stdin: Stream.encodeText(Stream.fromQueue(lines)),
          // A plugin's own output, were there any, holds account data.
          stderr: "ignore",
          forceKillAfter: "3 seconds",
        }),
      )
      .pipe(Effect.mapError(failed("start")));
    const send = (message: unknown) =>
      Effect.asVoid(Queue.offer(lines, `${Json.stringify(message)}\n`));
    yield* send({ ...job, bundle: code });
    const messages = handle.stdout.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.mapError(failed("exit")),
      Stream.mapEffect((line) =>
        Effect.try({ try: () => Json.parse(line), catch: failed("protocol") }).pipe(
          Effect.flatMap((value) => Effect.mapError(decodeMessage(value), failed("protocol"))),
        ),
      ),
    );
    return { messages, send };
  });

  /**
   * Runs a job that nobody is asked anything in and that ends with a line of one type; any other
   * last line is a failure.
   */
  const answer = <T extends Message["type"]>(
    type: T,
    modules: { readonly [name: string]: string },
    job: Json.Members,
  ) =>
    Effect.gen(function* () {
      const { messages } = yield* start(modules, job);
      const last = yield* Stream.runLast(messages);
      if (last._tag === "None") {
        return yield* new HostFailed({ reason: "exit" });
      }
      const message = last.value;
      if (message.type === "error") {
        return yield* pluginFailed(message);
      }
      return isAnswer(type, message) ? message : yield* new HostFailed({ reason: "protocol" });
    }).pipe(Effect.scoped);

  return PluginHost.of({
    scrape: Effect.fn("PluginHost.scrape")(function* <E>(scrape: Scrape, handlers: Handlers<E>) {
      return yield* Effect.gen(function* () {
        const scope = yield* Effect.scope;
        const { messages, send } = yield* start(
          { plugin: scrape.entry },
          {
            mode: "scrape",
            // The scrape adapter of ZenPlugins keeps startDate to itself: a plugin gets fromDate.
            preferences: Object.fromEntries(
              Object.entries(scrape.preferences).filter(([key]) => key !== "startDate"),
            ),
            data: Json.parse(scrape.data),
            fromDate: scrape.fromDate.toISOString(),
            isFirstRun: scrape.isFirstRun,
            deviceId: scrape.deviceId,
            // ZenPlugins' texts for the user are Russian first.
            locale: "ru",
          },
        );
        let output: Output | undefined;
        let failure: PluginFailed | undefined;
        yield* Stream.runForEachWhile(
          messages,
          Effect.fnUntraced(function* (message) {
            switch (message.type) {
              case "readLine": {
                const { id, image, inputType } = message;
                const prompt = { id, message: message.message, inputType };
                // Beside the lines: a plugin may go on while it waits for the user.
                yield* handlers.ask(image === undefined ? prompt : { ...prompt, image }).pipe(
                  Effect.flatMap((value) => send({ type: "input", id, value })),
                  Effect.forkIn(scope),
                );
                return true;
              }
              case "alert":
                yield* handlers.alert(message.message);
                return true;
              case "data":
                yield* handlers.save(Json.stringify(message.data));
                return true;
              case "result":
                yield* handlers.save(Json.stringify(message.data));
                output = { accounts: message.accounts, transactions: message.transactions };
                return false;
              case "error":
                if (message.data !== undefined) {
                  yield* handlers.save(Json.stringify(message.data));
                }
                failure = pluginFailed(message);
                return false;
              default:
                return yield* new HostFailed({ reason: "protocol" });
            }
          }),
        );
        if (failure !== undefined) {
          return yield* failure;
        }
        return output ?? (yield* new HostFailed({ reason: "exit" }));
      }).pipe(Effect.scoped);
    }),
    check: (entry) => Effect.asVoid(answer("loaded", { plugin: entry }, { mode: "check" })),
    receipt: Effect.fn("PluginHost.receipt")(function* (code, fetchers) {
      const modules = Object.fromEntries(
        fetchers.flatMap(({ entry, manifest, name }) => [
          [`manifest:${name}`, manifest],
          [`fetcher:${name}`, entry],
        ]),
      );
      const { receipt, status } = yield* answer("receipt", modules, {
        mode: "receipt",
        fetchers: fetchers.map(({ name }) => name),
        code,
      });
      return { status, receipt };
    }),
  });
});

export const layer = Layer.effect(PluginHost, make);
