import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as ServerConfig from "./config.ts";
import * as Database from "./persistence/Database.ts";

/** For the container's health check and the deploy script: 200 while the database answers. */
export const layerHealthRoute = HttpRouter.add(
  "GET",
  "/health",
  Effect.gen(function* () {
    const db = yield* Database.Database;
    yield* db.run(sql`SELECT 1`);
    return HttpServerResponse.text("ok");
  }).pipe(Effect.orElseSucceed(() => HttpServerResponse.empty({ status: 503 }))),
);

/** What a browser may do from the app's page, and for how long it need not ask again. */
export const cors = {
  allowedMethods: ["GET", "HEAD", "PUT", "POST", "DELETE"],
  allowedHeaders: ["authorization", "content-type", "if-none-match"],
  exposedHeaders: ["etag"],
  maxAge: 86_400,
} as const;

/** Browsers may call the routes only from the app's own page. */
export const layerCors = Layer.unwrap(
  Effect.gen(function* () {
    const { webOrigins } = yield* ServerConfig.ServerConfig;
    return HttpRouter.middleware(HttpMiddleware.cors({ ...cors, allowedOrigins: webOrigins }))
      .layer;
  }),
);

/** Where an app from before accounts were encrypted opens its sign-in. */
export const oldSignIn = "/oauth2/authorize";

/** What it is shown there, for its reader. */
export const tooOld = `This version of AqMoney is too old to sign in. Accounts are now encrypted and open with a key. Update the app, or open https://aqmoney.app.

Эта версия AqMoney слишком старая, войти в ней нельзя. Аккаунты теперь зашифрованы и открываются ключом. Обновите приложение или откройте https://aqmoney.app.

AqMoney-дің бұл нұсқасы тым ескі, онымен кіру мүмкін емес. Аккаунттар енді шифрланған және кілтпен ашылады. Қолданбаны жаңартыңыз немесе https://aqmoney.app бетін ашыңыз.
`;

/** The router takes the address with a slash at its end too, as those apps ask for it. */
export const layerOldSignInRoute = HttpRouter.add(
  "GET",
  oldSignIn,
  Effect.sync(() => HttpServerResponse.text(tooOld, { status: 410 })),
);
