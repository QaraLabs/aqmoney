import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as AddressLimiter from "./auth/AddressLimiter.ts";
import * as Authentication from "./auth/Authentication.ts";
import * as RateLimiter from "./auth/RateLimiter.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as DictionaryHttp from "./dictionary/http.ts";
import * as DocsHttp from "./docs/http.ts";
import * as Http from "./http.ts";
import * as McpHttp from "./mcp/http.ts";
import * as Mcp from "./mcp/Mcp.ts";
import * as Move from "./move/Move.ts";
import * as MoveHttp from "./move/http.ts";
import * as OAuthHttp from "./oauth/http.ts";
import * as OAuth from "./oauth/OAuth.ts";
import * as ReceiptsHttp from "./receipts/http.ts";
import * as Receipts from "./receipts/Receipts.ts";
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
import * as Vaults from "./vaults/Vaults.ts";
import * as VaultsHttp from "./vaults/http.ts";
import * as Synchronizer from "./zenmoney/Synchronizer.ts";
import * as ZenMoneyClient from "./zenmoney/ZenMoneyClient.ts";

export const layerRoutes = Layer.mergeAll(
  // Our own routes, for the web app.
  Layer.mergeAll(
    Http.layerHealthRoute,
    ZenMoneyHttp.layerRoutes,
    BackupHttp.layerRoutes,
    MembersHttp.layerRoutes,
    SetupHttp.layerRoutes,
    VaultsHttp.layerRoutes,
    DictionaryHttp.layerRoutes,
    MoveHttp.layerRoutes,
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
 * The services behind the routes: the ZenMoney-compatible API, receipts, over
 * `Auth`, `TagSuggester` and `Database`.
 */
export const layerApi = Layer.mergeAll(
  AddressLimiter.layer,
  Authentication.layer,
  OAuth.layer,
  Mcp.layer,
  Receipts.layer,
  Members.layer,
  Vaults.layer,
  Move.layer.pipe(Layer.provideMerge(Setup.layer)),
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
