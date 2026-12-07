import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Cookies from "effect/http/Cookies";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as ServerConfig from "./config.ts";
import { layerApp } from "./server.ts";

const webOrigin = "http://localhost:3000";

// A file, not `:memory:`: better-auth opens its own connection to the same database.
const layerConfig = Layer.effect(
  ServerConfig.ServerConfig,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped();
    return {
      host: "127.0.0.1",
      port: 0,
      publicUrl: "http://localhost",
      dbPath: path.join(directory, "test.db"),
      authSecret: Redacted.make("a secret only the tests know, long enough"),
      webOrigins: [webOrigin],
    };
  }),
);

/** The whole server, served in-process, with an HttpClient that reaches it. */
const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig),
  Layer.provide(NodeServices.layer),
);

const Session = Schema.Struct({ user: Schema.Struct({ email: Schema.String }) });

it.layer(layerServer)("server", (it) => {
  it.effect("answers the health check once the database is migrated", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get("/health");
      assert.strictEqual(response.status, 200);
      assert.strictEqual(yield* response.text, "ok");
    }),
  );

  it.effect("signs a user up and recognises their session", () =>
    Effect.gen(function* () {
      const signUp = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
        HttpClientRequest.setHeader("origin", webOrigin),
        HttpClientRequest.bodyJsonUnsafe({
          name: "Aigerim",
          email: "aigerim@example.com",
          password: "a long test password",
        }),
        HttpClient.execute,
      );
      assert.strictEqual(signUp.status, 200);

      const session = yield* HttpClient.get("/api/auth/get-session", {
        headers: { cookie: Cookies.toCookieHeader(signUp.cookies) },
      }).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Session)));
      assert.strictEqual(session.user.email, "aigerim@example.com");
    }),
  );
});
