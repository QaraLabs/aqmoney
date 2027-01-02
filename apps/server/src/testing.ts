// What the tests share: a server configuration over a throwaway database, and the recordings of
// ZenMoney (testdata/probes) with the account they were made on.
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpMethod from "effect/http/HttpMethod";

import * as Auth from "./auth/Auth.ts";
import * as ClientMetadata from "./auth/ClientMetadata.ts";
import * as ServerConfig from "./config.ts";
import * as Json from "./json/Json.ts";
import * as Database from "./persistence/Database.ts";
import { user as authUsers } from "./persistence/schema/auth.ts";
import { zenUsers } from "./persistence/schema/users.ts";

/** A configuration whose database is a file in a temporary directory, removed with the scope. */
export const layerConfig = (publicUrl: string) =>
  Layer.effect(
    ServerConfig.ServerConfig,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped();
      return {
        host: "127.0.0.1",
        port: 0,
        publicUrl,
        dbPath: path.join(directory, "test.db"),
        authSecret: Redacted.make("a secret only the tests know, long enough"),
        webOrigins: ["http://localhost:3000", "https://app.test"],
        signUp: true,
        ipHeader: Option.some("x-test-ip"),
        rateBurst: 120,
        rateEvery: Duration.millis(500),
        // Tests never reach the network.
        ratesEvery: Duration.zero,
      };
    }),
  );

/**
 * `Auth` with `fetch` in place of the network for client ID metadata documents; without one, a
 * test that names such a client fails.
 */
export const layerAuth = (
  fetch: ClientMetadata.ClientMetadata["Service"]["fetch"] = () =>
    Promise.reject(new Error("Tests never reach the network")),
) => Auth.layer.pipe(Layer.provide(Layer.succeed(ClientMetadata.ClientMetadata, { fetch })));

/** One recorded request and the answer ZenMoney gave. JSON values keep their numbers' source text. */
export interface Probe {
  readonly file: string;
  readonly method: HttpMethod.HttpMethod;
  readonly path: string;
  /** "test" for the test account's token, "invalid" for a wrong one, "none". */
  readonly auth: string;
  readonly contentType: string | null;
  /** Absent (null), a JSON value, or a string holding a raw text body. */
  readonly body: unknown;
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly answer: unknown;
}

const Recording = Schema.Struct({
  request: Schema.Struct({
    method: Schema.Literals(["GET", "POST", "PUT", "OPTIONS"]),
    url: Schema.String,
    auth: Schema.String,
    contentType: Schema.NullOr(Schema.String),
    body: Schema.Unknown,
  }),
  response: Schema.Struct({
    status: Json.Int,
    headers: Schema.Record(Schema.String, Schema.String),
    body: Schema.Unknown,
  }),
});

/** The recordings whose file name passes `wanted`, in the order they were made. */
export const loadProbes = Effect.fn("testing.loadProbes")(function* (
  wanted: (file: string) => boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.join(import.meta.dirname, "../testdata/probes");
  const files = (yield* fs.readDirectory(directory))
    .filter((file) => file.endsWith(".json") && wanted(file))
    .sort();
  return yield* Effect.forEach(
    files,
    Effect.fnUntraced(function* (file) {
      const text = yield* fs.readFileString(path.join(directory, file));
      const { request, response } = yield* Schema.decodeUnknownEffect(Recording)(Json.parse(text));
      const url = new URL(request.url);
      const probe: Probe = {
        file,
        method: request.method,
        path: url.pathname + url.search,
        auth: request.auth,
        contentType: request.contentType,
        body: request.body,
        status: response.status,
        headers: response.headers,
        answer: response.body,
      };
      return probe;
    }),
  );
});

export const probeUser = 1_000_001;
const probeAuthUser = "probe-user";
export const probeToken = "the-recorded-token";

/** The recorded account's categories: ids as recorded, synthetic titles. */
export const probeTags = {
  "f1ec504e-4a51-4095-a945-a2c690b525fc": "Cafes",
  "33a04840-250b-4e33-8fb2-baee753b6634": "Home",
  "b1e7546b-40fd-41dc-8775-8884a0cd0461": "Groceries",
  "a89e6b4a-e6aa-4a63-ac7b-4a29b31ae680": "Subscriptions",
  "6fa6541f-bb20-42ff-aac7-f7af317f26bd": "Health",
};

/** The login the recorded token belongs to, already known as ZenMoney user 1000001. */
export const seedProbeUser = Effect.gen(function* () {
  const db = yield* Database.Database;
  yield* db
    .insert(authUsers)
    .values({ id: probeAuthUser, name: "Probe", email: "user@example.invalid" });
  yield* db.insert(zenUsers).values({ id: probeUser, authUserId: probeAuthUser });
});

/** Only the recorded token is a session, of the seeded login. */
export const layerProbeAuth = Layer.succeed(
  Auth.Auth,
  Auth.Auth.of({
    handle: () => Effect.succeed(new Response(null, { status: 404 })),
    createClient: () => Effect.die("No recording registers a client"),
    tokenInfo: (token) =>
      Effect.succeed(
        token === probeToken
          ? {
              user: {
                id: probeAuthUser,
                email: "user@example.invalid",
                currency: "RUB",
                countryCode: null,
              },
              clientId: undefined,
            }
          : undefined,
      ),
    tokenUser: (token) =>
      Effect.succeed(
        token === probeToken
          ? {
              id: probeAuthUser,
              email: "user@example.invalid",
              currency: "RUB",
              countryCode: null,
            }
          : undefined,
      ),
    tokenClient: () => Effect.die("The recordings have no OAuth client"),
    createUser: () => Effect.die("The recordings sign nobody up"),
    setPassword: () => Effect.die("The recordings change no password"),
    verify: () => Effect.die("The recordings check no password"),
    deleteUser: () => Effect.die("The recordings delete no login"),
    forgetUsers: () => Effect.void,
    createToken: () => Effect.die("The recordings issue no token"),
    userByEmail: () => Effect.die("The recordings look nobody up"),
  }),
);

/** Sends a recording's request to the server the HttpClient reaches. */
export const sendProbe = Effect.fn("testing.sendProbe")(function* (probe: Probe) {
  const headers = new Map<string, string>();
  if (probe.contentType !== null) {
    headers.set("content-type", probe.contentType);
  }
  if (probe.method === "OPTIONS") {
    headers.set("origin", "http://localhost");
    headers.set("access-control-request-method", "POST");
    headers.set(
      "access-control-request-headers",
      probe.headers["Access-Control-Allow-Headers"] ?? "",
    );
  }
  if (probe.auth === "test") {
    headers.set("authorization", `Bearer ${probeToken}`);
  }
  if (probe.auth === "invalid") {
    headers.set("authorization", "Bearer not-a-real-token");
  }
  const request = HttpClientRequest.make(probe.method)(probe.path, { headers });
  const text = typeof probe.body === "string" ? probe.body : Json.stringify(probe.body);
  const response = yield* HttpClient.execute(
    probe.body === null || probe.method !== "POST"
      ? request
      : // The content type is the recorded header's, set above.
        HttpClientRequest.bodyUint8Array(
          request,
          new TextEncoder().encode(text),
          probe.contentType ?? "",
        ),
  );
  return { status: response.status, headers: response.headers, text: yield* response.text };
});
