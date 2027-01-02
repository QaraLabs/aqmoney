// Synthetic account. ZenMoney instrument ids (1 = USD, 2 = RUB) differ from ours.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import { starter } from "../account/starter.ts";
import * as Backup from "../backup/Backup.ts";
import * as Json from "../json/Json.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import * as Importer from "./Importer.ts";
import * as Links from "./Links.ts";
import * as Synchronizer from "./Synchronizer.ts";
import * as ZenMoneyClient from "./ZenMoneyClient.ts";

export const space = 1_000_001;

/** One request the client made to ZenMoney. */
export interface Call {
  readonly url: string;
  readonly authorization: string | undefined;
  /** The request's JSON text. */
  readonly body: string;
}

/** Exercise the real client codec against an in-memory transport. */
export const layerEngine = (zenmoney: (call: Call) => Response) => {
  const client = ZenMoneyClient.layer.pipe(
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
  );
  const store = Layer.sync(Documents.Documents, () => {
    const book = new Documents.Book();
    book.setDictionary([
      [
        "instrument",
        "643",
        { id: 643, title: "Ruble", shortTitle: "RUB", symbol: "₽", rate: 1, changed: 1 },
      ],
      [
        "instrument",
        "840",
        { id: 840, title: "Dollar", shortTitle: "USD", symbol: "$", rate: 80, changed: 1 },
      ],
    ]);
    return Documents.make(book, Documents.inMemory);
  });
  return Backup.layer.pipe(
    Layer.provideMerge(Layer.merge(Importer.layer, Synchronizer.layer)),
    Layer.provideMerge(Layer.mergeAll(Links.layer, Sync.layer, client)),
    Layer.provide(Suggest.layerTagSuggester),
    Layer.provideMerge(store),
  );
};

export const signUp = Effect.gen(function* () {
  yield* TestClock.setTime(1_800_000_000 * 1000);
  return yield* starter({ id: space, currency: 643, language: "ru" });
});

export const importAccount = Effect.fnUntraced(function* (token: string = "zenmoney-secret") {
  const importer = yield* Importer.Importer;
  return yield* importer.importAccount(space, Redacted.make(token));
});

export const fullSync = Effect.gen(function* () {
  const sync = yield* Sync.Sync;
  return yield* sync.diff(
    { space, user: space },
    Json.fromPlain({ currentClientTimestamp: 1_800_000_000, serverTimestamp: 0 }),
  );
});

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
  serverTimestamp: 1_800_000_000,
  instrument: [
    { id: 1, shortTitle: "USD", title: "Dollar", symbol: "$", rate: 1, changed: 1 },
    { id: 2, shortTitle: "RUB", title: "Ruble", symbol: "R", rate: 1, changed: 1 },
  ],
  user: [{ id: zenmoneyUser, changed: 5, currency: 1, parent: null, monthStartDay: 5, country: 1 }],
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
