// What the tests of the import and the sync share: a server whose ZenMoney is a function, and a
// made-up ZenMoney account. ZenMoney's instrument ids (1 = USD, 2 = RUB) differ from ours.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as Auth from "../auth/Auth.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Database from "../persistence/Database.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Suggest from "../suggest/Suggest.ts";
import { layerConfig } from "../testing.ts";

export const webOrigin = "http://localhost:3000";

/** The id of the first user of a new server. */
export const space = 1000001;

/** One request the server made to ZenMoney. */
export interface Call {
  readonly url: string;
  readonly authorization: string | undefined;
  /** The request's JSON text. */
  readonly body: string;
}

/**
 * The whole server over a throwaway database, served in-process, with `zenmoney` in place of the
 * network.
 */
export const layerServer = (zenmoney: (call: Call) => Response) =>
  layerHttp.pipe(
    Layer.provide(Dictionary.layerSeed),
    Layer.provideMerge(
      layerZenMoney.pipe(
        Layer.provide(
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.make((request, url) =>
              Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  zenmoney({
                    url: url.toString(),
                    authorization: request.headers["authorization"],
                    body:
                      request.body._tag === "Uint8Array"
                        ? new TextDecoder().decode(request.body.body)
                        : "",
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    Layer.provideMerge(layerApi),
    Layer.provide(Layer.mergeAll(Auth.layer, Suggest.layerTagSuggester)),
    Layer.provide(Database.layer),
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provide(layerConfig("http://localhost")),
    Layer.provide(NodeServices.layer),
  );

const SignedUp = Schema.Struct({ token: Schema.String });

/** Signs the first user up, in rubles, on a server that also has the dollar; their bearer token. */
export const signUp = Effect.gen(function* () {
  yield* TestClock.setTime(1800000000 * 1000);
  const dictionary = yield* Dictionary.Dictionary;
  yield* dictionary.storeRates("2026-12-01", new Map([["USD", "80"]]));
  const response = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
    HttpClientRequest.setHeader("origin", webOrigin),
    HttpClientRequest.bodyJsonUnsafe({
      name: "Aigerim",
      email: "aigerim@example.com",
      password: "a long test password",
      currency: "RUB",
    }),
    HttpClient.execute,
  );
  return (yield* HttpClientResponse.schemaBodyJson(SignedUp)(response)).token;
});

/** A POST with a JSON body; the answer's status and JSON. */
export const post = Effect.fnUntraced(function* (
  path: string,
  token: string | undefined,
  body: unknown,
) {
  const response = yield* HttpClientRequest.post(path).pipe(
    token === undefined ? (request) => request : HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe(body),
    HttpClient.execute,
  );
  return { status: response.status, json: yield* response.json };
});

export type Row = { readonly [name: string]: unknown };

export const zenmoneyUser = 555;
export const walletId = "0f0f0f0f-0000-4000-8000-000000000002";
export const tagId = "0f0f0f0f-0000-4000-8000-000000000010";
export const liveTransaction = "0f0f0f0f-0000-4000-8000-000000000020";

export const cash = (id: string, instrument: number, startBalance: number) => ({
  id,
  user: zenmoneyUser,
  role: null,
  private: false,
  changed: 5,
  instrument,
  title: "Wallet",
  startBalance,
  balance: startBalance,
  type: "cash",
  company: null,
  enableSMS: false,
  syncID: null,
  archive: false,
  inBalance: true,
  creditLimit: 0,
  enableCorrection: false,
  savings: null,
  balanceCorrectionType: "request",
});

export const debt = (id: string, instrument: number) => ({
  ...cash(id, instrument, 0),
  type: "debt",
  title: "Debt",
  inBalance: false,
});

/** An expense of 12.5 dollars from the wallet. */
export const transaction = (id: string, deleted: boolean) => ({
  id,
  user: zenmoneyUser,
  changed: 5,
  created: 5,
  deleted,
  incomeInstrument: 1,
  incomeAccount: walletId,
  income: 0,
  outcomeInstrument: 1,
  outcomeAccount: walletId,
  outcome: 12.5,
  tag: [tagId],
  merchant: null,
  payee: "Shop",
  originalPayee: null,
  comment: null,
  date: "2026-12-01",
  mcc: null,
  reminderMarker: null,
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
  latitude: null,
  longitude: null,
  qrCode: null,
  source: null,
  viewed: false,
  incomeBankID: null,
  outcomeBankID: null,
});

/** A full sync of the made-up account. */
export const zenmoneyAccount = {
  serverTimestamp: 1800000000,
  instrument: [
    { id: 1, shortTitle: "USD", title: "Dollar", symbol: "$", rate: 1, changed: 1 },
    { id: 2, shortTitle: "RUB", title: "Ruble", symbol: "R", rate: 1, changed: 1 },
  ],
  user: [{ id: zenmoneyUser, changed: 5, currency: 1, monthStartDay: 5, country: 1 }],
  account: [debt("0f0f0f0f-0000-4000-8000-000000000001", 2), cash(walletId, 1, 100)],
  tag: [
    {
      id: tagId,
      changed: 5,
      user: zenmoneyUser,
      title: "Imported",
      parent: null,
      showIncome: false,
      showOutcome: true,
      budgetIncome: false,
      budgetOutcome: true,
      required: null,
      icon: null,
      picture: null,
      color: null,
      archive: false,
      staticId: null,
    },
  ],
  transaction: [
    transaction(liveTransaction, false),
    transaction("0f0f0f0f-0000-4000-8000-000000000021", true),
  ],
};
