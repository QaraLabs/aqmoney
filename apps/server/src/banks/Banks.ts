// Bank sync: a user connects a bank through one of ZenMoney's open-source plugins (ZenPlugins),
// the server runs the plugin (PluginHost) and imports what it returns (Statements). Ours, not a
// part of ZenMoney's API: ZenMoney runs the same plugins inside its apps, on the user's device.
import { randomUUID } from "node:crypto";

import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import * as Documents from "../sync/Documents.ts";
import * as Catalog from "./Catalog.ts";
import * as Connections from "./Connections.ts";
import type { Preference } from "./manifest.ts";
import { fromDate } from "./period.ts";
import * as PluginHost from "./PluginHost.ts";
import * as Statements from "./Statements.ts";

/** No plugin of the checkout has this id. */
export class UnknownPlugin extends Schema.TaggedError<UnknownPlugin>()("UnknownPlugin", {
  plugin: Schema.String,
}) {
  override get message(): string {
    return `No bank plugin ${this.plugin}`;
  }
}

/** The settings given for a connection do not fit the plugin's settings form. */
export class InvalidPreferences extends Schema.TaggedError<InvalidPreferences>()(
  "InvalidPreferences",
  {
    /** The field of the form, never its value. */
    key: Schema.String,
    /** `unknown`: the form has no such field; `type`: not a string or a boolean; `required`. */
    reason: Schema.Literals(["unknown", "type", "required"]),
  },
) {
  override get message(): string {
    return `The setting ${this.key} is not valid: ${this.reason}`;
  }
}

/** The connection is being synced already. */
export class ConnectionBusy extends Schema.TaggedError<ConnectionBusy>()("ConnectionBusy", {}) {
  override get message(): string {
    return "The connection is already syncing";
  }
}

/** A sync ran past its limit and was stopped. */
export class SyncTimedOut extends Schema.TaggedError<SyncTimedOut>()("SyncTimedOut", {}) {
  override get message(): string {
    return "The bank sync took too long";
  }
}

export class JobNotFound extends Schema.TaggedError<JobNotFound>()("JobNotFound", {}) {
  override get message(): string {
    return "The user has no such sync job";
  }
}

/** The job does not wait for this answer: it was answered, timed out, or never asked. */
export class NotWaiting extends Schema.TaggedError<NotWaiting>()("NotWaiting", {}) {
  override get message(): string {
    return "The job is not waiting for this input";
  }
}

const isPluginFailed = Schema.is(PluginHost.PluginFailed);
const isHostFailed = Schema.is(PluginHost.HostFailed);
/** The failures whose message says all there is to say. */
const isPlainFailure = Schema.is(
  Schema.Union([
    SyncTimedOut,
    UnknownPlugin,
    Connections.ConnectionUnreadable,
    Statements.UnknownCurrency,
    Statements.IncompleteAccount,
  ]),
);

/** Why a sync failed, as its user is told. */
export interface JobError {
  /** The class of ZenPlugins' error, or "Error" for a failure that is not the plugin's. */
  readonly name: string;
  readonly message: string;
  /** The connection's settings must be fixed. */
  readonly fatal: boolean;
}

/** A sync that runs in the background, as its user sees it. */
export interface Job {
  readonly id: string;
  readonly connection: string;
  /** `input`: the plugin waits for the user to answer `prompt`. */
  readonly state: "running" | "input" | "done" | "failed";
  readonly prompt?: PluginHost.Prompt;
  /** What the plugin told the user. */
  readonly alerts?: ReadonlyArray<string>;
  readonly error?: JobError;
  readonly summary?: Statements.Summary;
  /** Unix seconds. */
  readonly started: number;
  readonly finished?: number;
}

/** How a running plugin reaches its user. */
export interface Interaction {
  /** The user's answer; null for none. */
  readonly ask: (prompt: PluginHost.Prompt) => Effect.Effect<string | null>;
  readonly alert: (message: string) => Effect.Effect<void>;
}

type SyncFailure =
  | ConnectionBusy
  | UnknownPlugin
  | Connections.BanksNotConfigured
  | Connections.ConnectionNotFound
  | Connections.ConnectionUnreadable
  | PluginHost.PluginFailed
  | PluginHost.HostFailed
  | Effect.Error<ReturnType<Statements.Statements["Service"]["importOutput"]>>;

export class Banks extends Context.Service<
  Banks,
  {
    readonly plugins: Effect.Effect<ReadonlyArray<Catalog.Plugin>>;
    /** Whether a plugin still loads in this host. Nothing of it runs. */
    readonly check: (
      plugin: string,
    ) => Effect.Effect<void, UnknownPlugin | PluginHost.PluginFailed | PluginHost.HostFailed>;
    /**
     * Makes a connection of a plugin and the settings its form asks for (the bank login and
     * password among them), which are stored sealed. The bank is first reached by a sync.
     */
    readonly connect: (
      space: number,
      plugin: string,
      preferences: Json.Members,
    ) => Effect.Effect<
      Connections.Connection,
      UnknownPlugin | InvalidPreferences | Connections.BanksNotConfigured | DatabaseError
    >;
    readonly connections: Connections.Connections["Service"]["list"];
    readonly disconnect: Connections.Connections["Service"]["remove"];
    readonly setAuto: Connections.Connections["Service"]["setAuto"];
    /**
     * Syncs, one after another, the connections set to sync by themselves that are a day old.
     * Nobody is there to answer a bank: one that asks, or refuses the settings, is not tried
     * again until its user turns it on.
     */
    readonly syncDue: Effect.Effect<void>;
    /** Runs the connection's plugin once and imports what it returns. */
    readonly sync: (
      space: number,
      connection: string,
      interaction: Interaction,
    ) => Effect.Effect<Statements.Summary, SyncFailure>;
    /**
     * Starts a sync in the background and answers its job. The job shows the plugin's questions
     * (`answer`) and how the sync ended. Jobs are kept in memory: a restart stops the syncs it
     * was running and forgets them; what a sync imports is written all at once or not at all.
     */
    readonly startSync: (
      space: number,
      connection: string,
    ) => Effect.Effect<
      Job,
      | ConnectionBusy
      | Connections.BanksNotConfigured
      | Connections.ConnectionNotFound
      | Connections.ConnectionUnreadable
      | DatabaseError
    >;
    readonly job: (space: number, id: string) => Effect.Effect<Job, JobNotFound>;
    /** Answers the question a job waits on; null tells the plugin there is no answer. */
    readonly answer: (
      space: number,
      id: string,
      prompt: number,
      value: string | null,
    ) => Effect.Effect<void, JobNotFound | NotWaiting>;
  }
>()("aqmoney/server/banks/Banks") {}

/** How long a plugin's question waits for the user. */
const inputTimeout = "5 minutes";
/** How long a background sync may run. */
const syncTimeout = "15 minutes";
/** Seconds between the syncs a connection makes by itself. */
const day = 86_400;
/** How long a finished job can still be read, in seconds. */
const jobKept = 3600;

/**
 * The settings as the app's form would store them: a checkbox is a boolean, anything else a
 * string, a field left out takes its default, and a required one must be there.
 */
export const checkPreferences = (
  form: ReadonlyArray<Preference>,
  input: Json.Members,
): Effect.Effect<Json.Members, InvalidPreferences> => {
  const fields = new Map(form.map((field) => [field.key, field]));
  const settings: { [key: string]: string | boolean } = {};
  for (const [key, value] of Object.entries(input)) {
    const field = fields.get(key);
    if (field === undefined) {
      return Effect.fail(new InvalidPreferences({ key, reason: "unknown" }));
    }
    if (value === null) {
      continue;
    }
    if (typeof value === "boolean") {
      settings[key] = value;
    } else if (typeof value === "string") {
      settings[key] = field.kind === "checkbox" ? value === "true" : value;
    } else if (Json.isNum(value)) {
      settings[key] = value.source;
    } else {
      return Effect.fail(new InvalidPreferences({ key, reason: "type" }));
    }
  }
  for (const field of form) {
    const value = settings[field.key];
    if (value !== undefined && value !== "") {
      continue;
    }
    if (field.kind === "checkbox") {
      settings[field.key] = field.default === "true";
    } else if (field.default !== "") {
      settings[field.key] = field.default;
    } else if (field.required) {
      return Effect.fail(new InvalidPreferences({ key: field.key, reason: "required" }));
    }
  }
  return Effect.succeed(settings);
};

/** A job and what its sync is doing. */
interface Running {
  readonly id: string;
  readonly space: number;
  readonly connection: string;
  readonly started: number;
  readonly alerts: Array<string>;
  state: Job["state"];
  prompt: PluginHost.Prompt | undefined;
  /** Takes the answer to `prompt`. */
  answer: Deferred.Deferred<string | null> | undefined;
  error: JobError | undefined;
  summary: Statements.Summary | undefined;
  finished: number | undefined;
}

const view = (job: Running): Job => ({
  id: job.id,
  connection: job.connection,
  state: job.state,
  ...(job.prompt !== undefined && { prompt: job.prompt }),
  ...(job.alerts.length > 0 && { alerts: [...job.alerts] }),
  ...(job.error !== undefined && { error: job.error }),
  ...(job.summary !== undefined && { summary: job.summary }),
  started: job.started,
  ...(job.finished !== undefined && { finished: job.finished }),
});

const seconds = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));

const make = Effect.gen(function* () {
  const catalog = yield* Catalog.Catalog;
  const connections = yield* Connections.Connections;
  const documents = yield* Documents.Documents;
  const host = yield* PluginHost.PluginHost;
  const statements = yield* Statements.Statements;
  // Background syncs end with the server.
  const scope = yield* Effect.scope;

  const jobs = new Map<string, Running>();
  /** When a connection was last tried by itself, so a failing bank is not asked every hour. */
  const tried = new Map<string, number>();
  /** The connections with a sync running. */
  const busy = new Set<string>();

  const pluginOf = Effect.fnUntraced(function* (id: string) {
    return (yield* catalog.plugin(id)) ?? (yield* new UnknownPlugin({ plugin: id }));
  });

  const run = Effect.fnUntraced(function* (space: number, id: string, interaction: Interaction) {
    const connection = yield* connections.open(space, id);
    const plugin = yield* pluginOf(connection.plugin);
    const started = new Date(yield* Clock.currentTimeMillis);
    const startDate = connection.preferences["startDate"];
    const output = yield* host.scrape(
      {
        entry: plugin.entry,
        preferences: connection.preferences,
        data: connection.data,
        fromDate: fromDate(
          typeof startDate === "string" ? startDate : "",
          connection.lastSync,
          started,
        ),
        isFirstRun: connection.lastSync === null,
        deviceId: id,
      },
      { ...interaction, save: (data) => connections.saveData(id, data) },
    );
    // The dictionary here has ZenMoney's banks only when an operator imported them.
    const company =
      plugin.company !== null &&
      (yield* documents.exists(Documents.shared, "company", String(plugin.company)))
        ? plugin.company
        : null;
    const summary = yield* statements.importOutput(space, company, output);
    yield* connections.synced(id, Math.floor(started.getTime() / 1000));
    return summary;
  });

  /** Shows the question on the job and waits for `answer`, the time limit, or the job's end. */
  const wait = (job: Running, prompt: PluginHost.Prompt) =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<string | null>();
      // One question at a time: a second one, asked while the first waits, replaces it.
      job.state = "input";
      job.prompt = prompt;
      job.answer = answer;
      return Option.getOrNull(yield* Effect.timeoutOption(Deferred.await(answer), inputTimeout));
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          if (job.prompt?.id !== prompt.id) {
            return;
          }
          job.prompt = undefined;
          job.answer = undefined;
          if (job.state === "input") {
            job.state = "running";
          }
        }),
      ),
    );

  /** What the job says of a failure that is not the plugin's, and the log beside it. */
  const failure = (job: Running, tag: string, message: string, detail?: Json.Members) =>
    // Which connection failed and how; never a setting, a question or an amount.
    Effect.as(
      Effect.logError("Bank sync failed", { connection: job.connection, failure: tag, ...detail }),
      { name: "Error", message, fatal: false } satisfies JobError,
    );

  const explain = (job: Running, error: unknown): Effect.Effect<JobError> => {
    if (isPluginFailed(error)) {
      return Effect.succeed({ name: error.kind, message: error.detail, fatal: error.fatal });
    }
    if (isHostFailed(error)) {
      return failure(job, error._tag, error.message, { reason: error.reason });
    }
    if (isPlainFailure(error)) {
      return failure(job, error._tag, error.message);
    }
    // Anything else can quote a document: it is named, not shown.
    const tag =
      typeof error === "object" &&
      error !== null &&
      "_tag" in error &&
      typeof error._tag === "string"
        ? error._tag
        : "defect";
    return failure(job, tag, "The bank's data could not be imported");
  };

  const background = (job: Running) =>
    run(job.space, job.connection, {
      ask: (prompt) => wait(job, prompt),
      alert: (message) => Effect.sync(() => void job.alerts.push(message)),
    }).pipe(
      Effect.timeoutOrElse({
        duration: syncTimeout,
        orElse: () => Effect.fail(new SyncTimedOut()),
      }),
      Effect.matchCauseEffect({
        onSuccess: (summary) =>
          Effect.sync(() => {
            job.summary = summary;
            job.state = "done";
          }),
        onFailure: (cause) =>
          Effect.map(explain(job, Cause.squash(cause)), (error) => {
            job.error = error;
            job.state = "failed";
          }),
      }),
      Effect.andThen(seconds),
      Effect.flatMap((finished) =>
        Effect.sync(() => {
          job.finished = finished;
        }),
      ),
      Effect.ensuring(Effect.sync(() => busy.delete(job.connection))),
    );

  const unattended = Effect.fnUntraced(function* (space: number, id: string) {
    let asked = false;
    busy.add(id);
    yield* run(space, id, {
      ask: () =>
        Effect.sync(() => {
          asked = true;
          return null;
        }),
      alert: () => Effect.void,
    }).pipe(
      Effect.timeoutOrElse({
        duration: syncTimeout,
        orElse: () => Effect.fail(new SyncTimedOut()),
      }),
      Effect.catchCause((cause) => {
        const error = Cause.squash(cause);
        const needsUser = asked || (isPluginFailed(error) && error.fatal);
        // The connection only: an error can quote the bank.
        return Effect.logWarning("Daily bank sync failed", { connection: id, needsUser }).pipe(
          Effect.andThen(needsUser ? connections.setAuto(space, id, false) : Effect.void),
        );
      }),
      Effect.ensuring(Effect.sync(() => busy.delete(id))),
    );
  });

  const syncDue = Effect.gen(function* () {
    if (!connections.configured) {
      return;
    }
    const now = yield* seconds;
    for (const { id, space } of yield* connections.due(now - day)) {
      if (busy.has(id) || now - (tried.get(id) ?? 0) < day) {
        continue;
      }
      tried.set(id, now);
      yield* unattended(space, id);
    }
  }).pipe(Effect.catchCause(() => Effect.logWarning("Daily bank sync did not run")));

  const owned = (space: number, id: string) => {
    const job = jobs.get(id);
    return job === undefined || job.space !== space
      ? Effect.fail(new JobNotFound())
      : Effect.succeed(job);
  };

  return Banks.of({
    plugins: catalog.plugins,
    check: Effect.fn("Banks.check")(function* (id) {
      yield* host.check((yield* pluginOf(id)).entry);
    }),
    connect: Effect.fn("Banks.connect")(function* (space, id, preferences) {
      if (!connections.configured) {
        return yield* new Connections.BanksNotConfigured();
      }
      const plugin = yield* pluginOf(id);
      const settings = yield* checkPreferences(plugin.preferences ?? [], preferences);
      return yield* connections.create(space, plugin.id, settings);
    }),
    connections: connections.list,
    disconnect: connections.remove,
    setAuto: connections.setAuto,
    syncDue,
    sync: Effect.fn("Banks.sync")(function* (space, id, interaction) {
      if (busy.has(id)) {
        return yield* new ConnectionBusy();
      }
      busy.add(id);
      return yield* run(space, id, interaction).pipe(
        Effect.ensuring(Effect.sync(() => busy.delete(id))),
      );
    }),
    startSync: Effect.fn("Banks.startSync")(function* (space, id) {
      yield* connections.open(space, id);
      const started = yield* seconds;
      if (busy.has(id)) {
        return yield* new ConnectionBusy();
      }
      busy.add(id);
      for (const [key, old] of jobs) {
        if (old.finished !== undefined && started - old.finished > jobKept) {
          jobs.delete(key);
        }
      }
      const job: Running = {
        id: randomUUID(),
        space,
        connection: id,
        started,
        alerts: [],
        state: "running",
        prompt: undefined,
        answer: undefined,
        error: undefined,
        summary: undefined,
        finished: undefined,
      };
      jobs.set(job.id, job);
      const snapshot = view(job);
      yield* Effect.forkIn(background(job), scope);
      return snapshot;
    }),
    job: (space, id) => Effect.map(owned(space, id), view),
    answer: Effect.fn("Banks.answer")(function* (space, id, prompt, value) {
      const job = yield* owned(space, id);
      const { answer } = job;
      if (job.state !== "input" || job.prompt?.id !== prompt || answer === undefined) {
        return yield* new NotWaiting();
      }
      job.state = "running";
      job.prompt = undefined;
      job.answer = undefined;
      yield* Deferred.succeed(answer, value);
    }),
  });
});

export const layer = Layer.effect(Banks, make);

/** Looks every hour for connections due their daily sync. */
export const layerSchedule = Layer.effectDiscard(
  Effect.gen(function* () {
    const banks = yield* Banks;
    yield* Effect.forkScoped(
      Effect.sleep("1 hour").pipe(Effect.andThen(banks.syncDue), Effect.forever),
    );
  }),
);
