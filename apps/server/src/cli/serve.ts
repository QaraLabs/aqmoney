import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import { runServer } from "../server.ts";
import { authSecret, banksKey, dbFlag, publicUrl, zenPlugins } from "./config.ts";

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
    Flag.withFallbackConfig(publicUrl),
  ),
  db: dbFlag,
  webOrigins: Flag.String("web-origins").pipe(
    Flag.withDescription("Origins of the web app, comma-separated (AQMONEY_WEB_ORIGINS)."),
    Flag.withFallbackConfig(Config.String("AQMONEY_WEB_ORIGINS")),
    Flag.withDefault("http://localhost:3000"),
  ),
  signUp: Flag.Boolean("sign-up").pipe(
    Flag.withDescription("Let anyone create an account (AQMONEY_SIGN_UP)."),
    Flag.withFallbackConfig(Config.Boolean("AQMONEY_SIGN_UP")),
    Flag.withDefault(false),
  ),
  ipHeader: Flag.String("ip-header").pipe(
    Flag.withDescription(
      "Header in which the proxy in front names the caller's address, such as cf-connecting-ip (AQMONEY_IP_HEADER).",
    ),
    Flag.withFallbackConfig(Config.String("AQMONEY_IP_HEADER")),
    Flag.optional,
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
    signUp,
    ipHeader,
    rateBurst,
    rateEvery,
    ratesEvery,
  }) {
    return yield* runServer.pipe(
      Effect.provideService(ServerConfig.ServerConfig, {
        host,
        port,
        publicUrl: publicUrl.replace(/\/+$/, ""),
        dbPath: db,
        authSecret: yield* authSecret,
        webOrigins: webOrigins.split(",").map((origin) => origin.trim()),
        signUp,
        ipHeader: Option.map(ipHeader, (name) => name.toLowerCase()),
        rateBurst,
        rateEvery,
        ratesEvery: ratesEvery === "0" ? Duration.zero : ratesEvery,
        zenPlugins: yield* zenPlugins,
        banksKey: yield* banksKey,
      }),
    );
  }),
).pipe(Command.withDescription("Run the server until it is stopped."));
