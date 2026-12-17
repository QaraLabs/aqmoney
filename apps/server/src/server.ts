import * as NodeHttp from "node:http";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";

import * as AddressLimiter from "./auth/AddressLimiter.ts";
import * as Auth from "./auth/Auth.ts";
import * as Authentication from "./auth/Authentication.ts";
import * as ClientMetadata from "./auth/ClientMetadata.ts";
import * as RateLimiter from "./auth/RateLimiter.ts";
import * as Banks from "./banks/Banks.ts";
import * as Catalog from "./banks/Catalog.ts";
import * as Connections from "./banks/Connections.ts";
import * as BanksHttp from "./banks/http.ts";
import * as PluginHost from "./banks/PluginHost.ts";
import * as Statements from "./banks/Statements.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as DocsHttp from "./docs/http.ts";
import * as Http from "./http.ts";
import * as McpHttp from "./mcp/http.ts";
import * as Mcp from "./mcp/Mcp.ts";
import * as OAuthHttp from "./oauth/http.ts";
import * as OAuth from "./oauth/OAuth.ts";
import * as Database from "./persistence/Database.ts";
import * as Rates from "./rates/Rates.ts";
import * as ReceiptsHttp from "./receipts/http.ts";
import * as Receipts from "./receipts/Receipts.ts";
import * as ServerLogger from "./serverLogger.ts";
import * as SetupHttp from "./setup/http.ts";
import * as Setup from "./setup/Setup.ts";
import * as SuggestHttp from "./suggest/http.ts";
import * as Suggest from "./suggest/Suggest.ts";
import * as Documents from "./sync/Documents.ts";
import * as SyncHttp from "./sync/http.ts";
import * as Sync from "./sync/Sync.ts";
import * as Users from "./users/Users.ts";
import * as BackupHttp from "./backup/http.ts";
import * as ZenMoneyHttp from "./zenmoney/http.ts";
import * as Backup from "./backup/Backup.ts";
import * as Members from "./users/Members.ts";
import * as MembersHttp from "./users/http.ts";
import * as Importer from "./zenmoney/Importer.ts";
import * as Links from "./zenmoney/Links.ts";
import * as Synchronizer from "./zenmoney/Synchronizer.ts";
import * as ZenMoneyClient from "./zenmoney/ZenMoneyClient.ts";

const layerRoutes = Layer.mergeAll(
  // Our own routes, for the web app.
  Layer.mergeAll(
    Http.layerHealthRoute,
    ZenMoneyHttp.layerRoutes,
    BackupHttp.layerRoutes,
    BanksHttp.layerRoutes,
    MembersHttp.layerRoutes,
    SetupHttp.layerRoutes,
  ).pipe(Layer.provide(Http.layerCors)),
  // ZenMoney's, with ZenMoney's own CORS and its 404 for everything else.
  SyncHttp.layerRoutes,
  SuggestHttp.layerRoutes,
  OAuthHttp.layerRoutes,
  McpHttp.layerRoutes,
  ReceiptsHttp.layerRoutes,
  // The API reference, at / and /docs.
  DocsHttp.layerRoutes,
  Http.layerFallbackRoute,
);

/**
 * Every route, served. It needs the services below; tests bring their own `Auth` and
 * `TagSuggester`. The router's request log stays off: it prints URLs, and auth links carry
 * tokens in theirs.
 */
export const layerHttp = HttpRouter.serve(layerRoutes, { disableLogger: true });

/**
 * Bank sync, over the sync engine and the dictionary. It runs ZenPlugins code in processes of
 * its own, so it needs Node's services.
 */
export const layerBanks = Banks.layer.pipe(
  Layer.provide(
    Layer.mergeAll(Catalog.layer, Connections.layer, PluginHost.layer, Statements.layer),
  ),
);

/** Receipts by QR code, fetched by ZenPlugins' receipt fetchers in the same host. */
const layerReceipts = Receipts.layer.pipe(Layer.provide(PluginHost.layer));

/**
 * The services behind the routes: the ZenMoney-compatible API, bank sync and receipts, over
 * `Auth`, `TagSuggester` and `Database`.
 */
export const layerApi = Layer.mergeAll(
  AddressLimiter.layer,
  Authentication.layer,
  OAuth.layer,
  Mcp.layer,
  layerBanks,
  layerReceipts,
  Members.layer,
  Setup.layer,
).pipe(
  Layer.provideMerge(Layer.mergeAll(Users.layer, RateLimiter.layer)),
  Layer.provideMerge(Layer.mergeAll(Sync.layer, Dictionary.layer)),
  Layer.provideMerge(Layer.mergeAll(Documents.layer, Suggest.layer)),
);

/**
 * The import from ZenMoney and the two-way sync with it, over the API's services and an
 * `HttpClient` that reaches ZenMoney; tests bring a canned one.
 */
export const layerZenMoney = Layer.mergeAll(
  Backup.layer.pipe(Layer.provideMerge(Importer.layer)),
  Synchronizer.layer,
).pipe(Layer.provideMerge(Links.layer), Layer.provide(ZenMoneyClient.layer));

/** The whole server. Tests serve this in-process; `runServer` adds the listener. */
export const layerApp = layerHttp.pipe(
  // The seed first, so the first rates meet a seeded dictionary and not an empty one.
  Layer.provide(
    Rates.layerRefresh.pipe(Layer.provide(Rates.layer), Layer.provide(FetchHttpClient.layer)),
  ),
  Layer.provide(Dictionary.layerSeed),
  Layer.provide(layerZenMoney.pipe(Layer.provide(FetchHttpClient.layer))),
  Layer.provide(Banks.layerSchedule),
  Layer.provide(layerApi),
  Layer.provide(
    Layer.mergeAll(Auth.layer.pipe(Layer.provide(ClientMetadata.layer)), Suggest.layerTagSuggester),
  ),
  Layer.provide(Database.layer),
);

/**
 * What the commands other than `serve` work on: the same database, migrated and with its
 * dictionary seeded, and no listener.
 */
export const layerAdmin = Layer.mergeAll(
  Auth.layer.pipe(Layer.provide(ClientMetadata.layer)),
  Rates.layer.pipe(Layer.provide(FetchHttpClient.layer)),
).pipe(
  Layer.provide(Dictionary.layerSeed),
  Layer.provideMerge(Dictionary.layer),
  Layer.provideMerge(Documents.layer),
  Layer.provideMerge(Database.layer),
);

/** What the `bank` commands work on: bank sync and the users, beside the rest of `layerAdmin`. */
export const layerBankAdmin = Layer.mergeAll(layerBanks, Users.layer).pipe(
  Layer.provide(Sync.layer),
  Layer.provide(Suggest.layerTagSuggester),
  Layer.provideMerge(layerAdmin),
);

const layerHttpServer = Layer.unwrap(
  Effect.gen(function* () {
    const { host, port } = yield* ServerConfig.ServerConfig;
    return NodeHttpServer.layer(NodeHttp.createServer, { host, port });
  }),
);

/** Runs until interrupted; needs ServerConfig. */
export const runServer = Layer.launch(
  layerApp.pipe(Layer.provide(layerHttpServer), Layer.provide(ServerLogger.layer)),
);
