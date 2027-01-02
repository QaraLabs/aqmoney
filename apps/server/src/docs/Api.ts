// The server's routes as an `HttpApi` contract: for the OpenAPI document, the Scalar page and the Worker's edge, which
// lets nothing else through (workerEdge.ts). The routes themselves are plain `HttpRouter` handlers, for they read and
// write binary frames. `http.test.ts` checks that every operation here reaches a route.
import * as Schema from "effect/Schema";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as HttpApiSecurity from "effect/http-api/HttpApiSecurity";
import * as OpenApi from "effect/http-api/OpenApi";

/** Declares the token of a sealed account; it is never served. */
class AccountToken extends HttpApiMiddleware.Service<AccountToken>()("AccountToken", {
  security: {
    account: HttpApiSecurity.bearer.pipe(
      HttpApiSecurity.annotate(
        OpenApi.Description,
        "`<id>.<secret>`, both derived on the device from the account key (docs/internals/encryption.md).",
      ),
    ),
  },
}) {}

/** One of our `{"error": code}` answers. */
const refusal = <const Codes extends ReadonlyArray<string>>(status: number, ...codes: Codes) =>
  Schema.Struct({ error: Schema.Literals(codes) }).pipe(HttpApiSchema.status(status));

const Health = HttpApiGroup.make("health")
  .add(
    HttpApiEndpoint.get("health", "/health", {
      success: Schema.Literal("ok").pipe(HttpApiSchema.asText()),
      error: HttpApiSchema.Empty(503),
    }).annotate(OpenApi.Summary, "Check that the server and its database answer"),
  )
  .annotate(OpenApi.Description, "For the container's health check.");

const ourErrors = [
  refusal(400, "invalid_request"),
  refusal(401, "unauthorized"),
  refusal(405, "method_not_allowed"),
  refusal(413, "invalid_request"),
  refusal(429, "too_many_requests"),
  refusal(500, "internal_error"),
];

const notFound = refusal(404, "not_found");

const Sealed = Schema.String.annotate({
  description: "Bytes as base64url, sealed on the device. The server cannot open them.",
});
const Login = Schema.Struct({
  id: Schema.String,
  secret: Schema.String.annotate({ description: "SHA-256 of the login's secret, base64url." }),
});
const Member = Schema.Number.annotate({
  description: "The number the account's documents know the person by.",
});
const Frames = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array());
const frames = (description: string) =>
  Frames.annotate({
    description: `${description} A frame is the length of a JSON header (4 bytes, big endian), the header, the length of the data and the data.`,
  });
const entry = "`{seq, epoch, copy, prev}` and the sealed entry";
const behind = refusal(409, "behind");
const Replaces = Schema.String.annotate({
  description:
    "SHA-256 of the sealed keyring this one was made from, base64url. When the login has another by now, the answer is `behind`.",
});

const AccountGroup = HttpApiGroup.make("account")
  .add(
    HttpApiEndpoint.get("account", "/v1/account", {
      success: Schema.Struct({
        member: Member,
        owner: Schema.Boolean,
        epoch: Schema.Number,
        members: Schema.Array(Member),
        keyring: Sealed,
        handover: Schema.NullOr(Sealed),
      }),
      error: ourErrors,
    }).annotate(OpenApi.Summary, "Read the login's place in the account and its sealed key"),
    HttpApiEndpoint.put("rekey", "/v1/account", {
      payload: frames(
        "One frame: `{epoch, keyring, replaces, login?, records?, entry?, handovers?}`, and, with `entry`, the account as a full copy sealed by the next epoch's key.",
      ),
      success: HttpApiSchema.NoContent,
      error: [
        ...ourErrors,
        refusal(403, "owner_only"),
        behind,
        refusal(409, "taken"),
        refusal(413, "account_too_large"),
      ],
    })
      .annotate(OpenApi.Summary, "Replace the account key, the vault's key, or both")
      .annotate(
        OpenApi.Description,
        "`epoch` is that of the key in the keyring: the account's, or the next one's with `entry`. `replaces` is the SHA-256 of the sealed keyring this one was made from. With `login`, `records` is everything the login keeps, sealed again, each as `{version, data}` with the version it was read at. Whenever one of them is not the present one, the answer is `behind`. With `entry`, a member without a handover loses their login.",
      ),
    HttpApiEndpoint.delete("deleteAccount", "/v1/account", {
      query: Schema.Struct({
        head: Schema.optionalKey(
          Schema.NumberFromString.annotate({
            description: "Delete only while this is the last entry; 0 for an empty account.",
          }),
        ),
      }),
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, behind],
    })
      .annotate(OpenApi.Summary, "Delete the login and what it keeps")
      .annotate(
        OpenApi.Description,
        "With the owner's login goes the whole account: its entries and everyone's logins.",
      ),
    HttpApiEndpoint.post("invite", "/v1/logins", {
      payload: Schema.Struct({
        member: Member,
        login: Login,
        keyring: Sealed,
        owner: Schema.Struct({
          keyring: Sealed,
          replaces: Replaces,
          head: Schema.Number.annotate({
            description:
              "The last entry the owner has seen. After a later one the answer is `behind`.",
          }),
        }).annotate({ description: "The owner's own keyring, with the new member in it." }),
      }),
      success: HttpApiSchema.Empty(201),
      error: [
        ...ourErrors,
        refusal(403, "owner_only"),
        behind,
        refusal(409, "taken"),
        refusal(413, "account_too_large"),
      ],
    }).annotate(OpenApi.Summary, "Make a login for someone the account is shared with"),
    HttpApiEndpoint.get("entries", "/v1/vault", {
      query: Schema.Struct({
        after: Schema.optionalKey(
          Schema.NumberFromString.annotate({ description: "The last entry the device has." }),
        ),
      }),
      success: frames(
        `First a frame \`{head, epoch, now}\` without data, then one for each entry after \`after\`: ${entry}.`,
      ),
      error: ourErrors,
    }).annotate(OpenApi.Summary, "Read the account's sealed entries"),
    HttpApiEndpoint.post("append", "/v1/vault", {
      payload: frames(`One frame: ${entry}.`),
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, behind, refusal(413, "account_too_large")],
    })
      .annotate(OpenApi.Summary, "Append the next sealed entry")
      .annotate(
        OpenApi.Description,
        "Only if `seq` follows the last one: otherwise another device was first, and the answer is `behind`. A full copy (`copy`) deletes every entry before it.",
      ),
    HttpApiEndpoint.get("record", "/v1/records/:name", {
      params: Schema.Struct({ name: Schema.String }),
      success: Schema.Struct({ version: Schema.Number, data: Sealed }),
      error: [...ourErrors, notFound],
    }).annotate(OpenApi.Summary, "Read what the login keeps under a name"),
    HttpApiEndpoint.put("saveRecord", "/v1/records/:name", {
      params: Schema.Struct({ name: Schema.String }),
      payload: Schema.Struct({
        version: Schema.Number.annotate({ description: "The version it replaces; 0 for none." }),
        data: Sealed,
      }),
      success: Schema.Struct({ version: Schema.Number }),
      error: [...ourErrors, behind],
    }).annotate(OpenApi.Summary, "Keep something under a name"),
    HttpApiEndpoint.delete("removeRecord", "/v1/records/:name", {
      params: Schema.Struct({ name: Schema.String }),
      success: HttpApiSchema.NoContent,
      error: ourErrors,
    }).annotate(OpenApi.Summary, "Delete what is kept under a name"),
    HttpApiEndpoint.get("passkeys", "/v1/passkeys", {
      success: Schema.Struct({
        passkeys: Schema.Array(Schema.Struct({ id: Schema.String, about: Sealed })),
      }),
      error: ourErrors,
    }).annotate(OpenApi.Summary, "List the passkeys that open the login's account key"),
    HttpApiEndpoint.post("addPasskey", "/v1/passkeys", {
      payload: Schema.Struct({
        id: Schema.String,
        secret: Schema.String.annotate({
          description: "SHA-256 of the passkey's bearer secret, base64url.",
        }),
        key: Sealed.annotate({ description: "The account key, sealed by the passkey's secret." }),
        about: Sealed,
      }),
      success: HttpApiSchema.Empty(201),
      error: [...ourErrors, refusal(409, "taken"), refusal(413, "account_too_large")],
    })
      .annotate(OpenApi.Summary, "Let a passkey open the login's account key")
      .annotate(OpenApi.Description, "A new account key ends every passkey of the login."),
    HttpApiEndpoint.delete("removePasskey", "/v1/passkeys/:id", {
      params: Schema.Struct({ id: Schema.String }),
      success: HttpApiSchema.NoContent,
      error: ourErrors,
    }).annotate(OpenApi.Summary, "Take a passkey's access away"),
    HttpApiEndpoint.get("passkey", "/v1/passkey", {
      success: Schema.Struct({ key: Sealed }),
      error: ourErrors,
    })
      .annotate(OpenApi.Summary, "Read the sealed account key a passkey opens")
      .annotate(
        OpenApi.Description,
        "The token is the passkey's own `<id>.<secret>`, both derived on the device from the secret its PRF extension makes. It is good for nothing else.",
      ),
    HttpApiEndpoint.post("accountReceipt", "/v1/receipts", {
      payload: Schema.Struct({
        code: Schema.String.annotate({ description: "The text of the receipt's QR code." }),
      }),
      success: Schema.Record(Schema.String, Schema.Unknown).annotate({
        description: "The receipt: its shop, date, total and items.",
      }),
      error: [...ourErrors, notFound, refusal(502, "receipt_unavailable")],
    })
      .annotate(OpenApi.Summary, "Read a receipt by its QR code")
      .annotate(
        OpenApi.Description,
        "Asks the fiscal operator, which answers no browser. The code is neither kept nor logged.",
      ),
  )
  .annotate(
    OpenApi.Description,
    "An account whose content is sealed on its reader's devices. The server keeps it and cannot read it.",
  )
  .middleware(AccountToken);

const NewAccountGroup = HttpApiGroup.make("accounts")
  .add(
    HttpApiEndpoint.post("createAccount", "/v1/accounts", {
      payload: Schema.Struct({
        vault: Schema.String,
        member: Member,
        login: Login,
        keyring: Sealed,
      }),
      success: HttpApiSchema.Empty(201),
      error: [...ourErrors, refusal(403, "sign_up_closed"), refusal(409, "taken")],
    }).annotate(OpenApi.Summary, "Make an empty account and its owner's login"),
    HttpApiEndpoint.post("readOldAccount", "/v1/move", {
      payload: Schema.Struct({ email: Schema.String, password: Schema.String }),
      success: Schema.Unknown.annotate({
        description: "Everything the server has about the account, for the app to seal.",
      }),
      error: [
        ...ourErrors,
        refusal(401, "wrong_credentials"),
        refusal(409, "shared_account"),
        refusal(429, "too_many_attempts"),
      ],
    }).annotate(OpenApi.Summary, "Take out an account made with an email and a password"),
    HttpApiEndpoint.delete("deleteOldAccount", "/v1/move", {
      payload: Schema.Struct({
        email: Schema.String,
        password: Schema.String,
        state: Schema.String.annotate({ description: "As it came with the account." }),
      }),
      success: HttpApiSchema.NoContent,
      error: [
        ...ourErrors,
        refusal(401, "wrong_credentials"),
        refusal(409, "shared_account"),
        behind,
      ],
    })
      .annotate(OpenApi.Summary, "Delete an account made with an email and a password")
      .annotate(
        OpenApi.Description,
        "Only as it was read: when something was written to it since, the answer is `behind`.",
      ),
  )
  .annotate(OpenApi.Description, "Making a sealed account, new or out of an old one.");

const DictionaryGroup = HttpApiGroup.make("dictionary")
  .add(
    HttpApiEndpoint.get("dictionary", "/v1/dictionary", {
      success: Schema.Struct({
        instrument: Schema.Array(Schema.Unknown),
        country: Schema.Array(Schema.Unknown),
        company: Schema.Array(Schema.Unknown),
      }),
      error: refusal(500, "internal_error"),
    }).annotate(OpenApi.Summary, "Read the currencies, with their rates, and the countries"),
    HttpApiEndpoint.get("rates", "/v1/rates/:id", {
      params: Schema.Struct({ id: Schema.String }),
      success: Schema.Struct({
        rates: Schema.Array(Schema.Tuple([Schema.String, Schema.Number])).annotate({
          description: "Date and price of one unit in RUB, oldest first.",
        }),
      }),
      error: [refusal(400, "invalid_request"), refusal(500, "internal_error")],
    }).annotate(OpenApi.Summary, "Read a currency's rate by date"),
  )
  .annotate(OpenApi.Description, "Public data, the same for everyone. No token.");

export const Api = HttpApi.make("AqMoneyApi")
  .add(Health, NewAccountGroup, AccountGroup, DictionaryGroup)
  .annotate(OpenApi.Title, "AqMoney API")
  .annotate(OpenApi.Version, "1.0.0")
  .annotate(
    OpenApi.Description,
    "Keeps accounts sealed on their readers' devices, which this server cannot open. Source: https://github.com/QaraLabs/aqmoney",
  );
