// The app's Cloudflare Worker, `aqmoney`, deployed by Alchemy (docs/operations/deployment.md).
// What the worker is lives in worker.config.ts, which `vp dev` and `vp build` read too.
//
// Stage `prod` is the Worker itself: the build, its bindings and its custom domain. Any other
// stage is a pull request's preview, uploaded as a version of the production Worker that takes
// no traffic and is served at `<stage>-aqmoney.<subdomain>.workers.dev`. A preview therefore
// shares production's settings and creates nothing of its own.
//
// Alchemy keeps what it deployed in the account itself (`Cloudflare.state()`), so CI and a
// maintainer's machine see the same state.
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { adopt } from "alchemy/AdoptPolicy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as Worker from "./worker.config.ts";

const production = "prod";

export default Alchemy.Stack(
  "AqMoneyWeb",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    // The deploy's name in Cloudflare's list of versions: the build's version, from CI.
    const message = Option.getOrUndefined(
      yield* Config.option(Config.String("AQMONEY_DEPLOY_MESSAGE")),
    );

    const web = yield* Cloudflare.Website.Vite("Web", {
      main: Worker.main,
      compatibility: { date: Worker.compatibilityDate, flags: Worker.compatibilityFlags },
      assets: {
        runWorkerFirst: Worker.runWorkerFirst,
        notFoundHandling: "single-page-application",
      },
      env: {
        RECEIPT_LIMIT: Cloudflare.RateLimit("RECEIPT_LIMIT", {
          namespaceId: Worker.receiptLimit.namespaceId,
          simple: { limit: Worker.receiptLimit.limit, period: Worker.receiptLimit.period },
        }),
      },
      ...(stage === production
        ? {
            name: "aqmoney",
            // The app's custom domain, such as `money.example.com`, in a zone of the same
            // account. Without one the app is served at aqmoney.<subdomain>.workers.dev.
            domain: Option.getOrUndefined(yield* Config.option(Config.String("APP_DOMAIN"))),
            // Pull requests' previews are versions of this Worker, at their own workers.dev URLs.
            workersDev: { enabled: true, previewsEnabled: true },
            // Nothing about a request is kept: no Workers Logs, no traces. The receipt call
            // carries the user's token and the receipt's QR text through the worker.
            observability: { enabled: false },
            version: { message },
          }
        : {
            version: {
              parent: yield* Cloudflare.Worker.ref("Web", { stage: production }),
              // The preview URL's prefix, which allows only lowercase letters, digits and dashes:
              // a maintainer's own stage is `live_<user>`.
              alias: stage.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
              message,
            },
          }),
    });
    return { url: web.url };
    // The Worker existed before Alchemy deployed it: take it over rather than fail.
  }).pipe(adopt(true)),
);
