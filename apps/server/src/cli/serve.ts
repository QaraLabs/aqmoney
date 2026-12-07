import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import { runServer } from "../server.ts";

const flags = {
  host: Flag.String("host").pipe(
    Flag.withDescription("Address to listen on (AQMONEY_HOST)."),
    Flag.withFallbackConfig(Config.String("AQMONEY_HOST")),
    Flag.withDefault("127.0.0.1"),
  ),
  port: Flag.Int("port").pipe(
    Flag.withDescription("Port to listen on (AQMONEY_PORT)."),
    Flag.withFallbackConfig(Config.Port("AQMONEY_PORT")),
    Flag.withDefault(8080),
  ),
  publicUrl: Flag.String("public-url").pipe(
    Flag.withDescription("Where clients reach this server (AQMONEY_PUBLIC_URL)."),
    Flag.withFallbackConfig(Config.String("AQMONEY_PUBLIC_URL")),
    Flag.withDefault("http://localhost:8080"),
  ),
  db: Flag.String("db").pipe(
    Flag.withDescription("SQLite file, created if missing (AQMONEY_DB)."),
    Flag.withFallbackConfig(Config.String("AQMONEY_DB")),
    Flag.withDefault("data/aqmoney.db"),
  ),
  webOrigins: Flag.String("web-origins").pipe(
    Flag.withDescription("Origins of the web app, comma-separated (AQMONEY_WEB_ORIGINS)."),
    Flag.withFallbackConfig(Config.String("AQMONEY_WEB_ORIGINS")),
    Flag.withDefault("http://localhost:3000"),
  ),
  rateBurst: Flag.Int("rate-burst").pipe(
    Flag.withDescription("Per-user request limit: requests in a burst (AQMONEY_RATE_BURST)."),
    Flag.withFallbackConfig(Config.Int("AQMONEY_RATE_BURST")),
    Flag.withDefault(120),
  ),
  rateEvery: Flag.String("rate-every").pipe(
    Flag.withSchema(Schema.DurationFromString),
    Flag.withDescription(
      'Per-user request limit: time for one request to come back, such as "500 millis" (AQMONEY_RATE_EVERY).',
    ),
    Flag.withFallbackConfig(Config.Duration("AQMONEY_RATE_EVERY")),
    Flag.withDefault(Duration.millis(500)),
  ),
  ratesEvery: Flag.String("rates-every").pipe(
    Flag.withDescription(
      'How often exchange rates are fetched, such as "6 hours"; 0 for never (AQMONEY_RATES_EVERY).',
    ),
    Flag.withFallbackConfig(Config.String("AQMONEY_RATES_EVERY")),
    Flag.withDefault("6 hours"),
    Flag.withSchema(Schema.Union([Schema.Literal("0"), Schema.DurationFromString])),
  ),
};

export const serveCommand = Command.make(
  "serve",
  flags,
  // Untraced: a span that lasts the whole process would parent everything the server does.
  Effect.fnUntraced(function* ({
    host,
    port,
    publicUrl,
    db,
    webOrigins,
    rateBurst,
    rateEvery,
    ratesEvery,
  }) {
    // Environment only: a flag would show the secret in the process list.
    const authSecret = yield* Config.Redacted("AQMONEY_AUTH_SECRET");
    return yield* runServer.pipe(
      Effect.provideService(ServerConfig.ServerConfig, {
        host,
        port,
        publicUrl: publicUrl.replace(/\/+$/, ""),
        dbPath: db,
        authSecret,
        webOrigins: webOrigins.split(",").map((origin) => origin.trim()),
        rateBurst,
        rateEvery,
        ratesEvery: ratesEvery === "0" ? Duration.zero : ratesEvery,
      }),
    );
  }),
).pipe(Command.withDescription("Run the server until it is stopped."));
