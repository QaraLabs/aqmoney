// The server's routes as an `HttpApi` contract, for the OpenAPI document and the Scalar page and
// nothing else: the routes themselves are plain `HttpRouter` handlers, since the ZenMoney-compatible
// ones answer as the recordings show (their own 404s, CORS and body parser) and an HttpApi server
// would not. `http.test.ts` checks that every operation here reaches a route.
import * as Schema from "effect/Schema";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as HttpApiSecurity from "effect/http-api/HttpApiSecurity";
import * as OpenApi from "effect/http-api/OpenApi";

/** Declares the bearer token in the document; it is never served. */
class Bearer extends HttpApiMiddleware.Service<Bearer>()("Bearer", {
  security: {
    bearer: HttpApiSecurity.bearer.pipe(
      HttpApiSecurity.annotate(
        OpenApi.Description,
        "An OAuth access token from /oauth2/token/, or a token from `aqmoney-server token create`.",
      ),
    ),
  },
}) {}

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

/** ZenMoney's `{"error": {"code", "message"}}` answers. */
const zenMoneyError = (status: number, description: string) =>
  Schema.Struct({ error: Schema.Struct({ code: Schema.String, message: Schema.String }) })
    .annotate({ description })
    .pipe(HttpApiSchema.status(status));

const unauthorized = Schema.String.pipe(HttpApiSchema.asText(), HttpApiSchema.status(401)).annotate(
  { description: "`Unauthorized`, with a `WWW-Authenticate: Bearer` header." },
);

const zenMoneyErrors = [
  refusal(400, "invalid_request"),
  unauthorized,
  zenMoneyError(429, "Too many requests."),
  zenMoneyError(500, "ZenMoney's generic server error."),
];

const Health = HttpApiGroup.make("health")
  .add(
    HttpApiEndpoint.get("health", "/health", {
      success: Schema.Literal("ok").pipe(HttpApiSchema.asText()),
      error: HttpApiSchema.Empty(503),
    }).annotate(OpenApi.Summary, "Check that the server and its database answer"),
  )
  .annotate(OpenApi.Description, "For the container's health check.");

/** A diff body: the two timestamps, and the changed objects by entity name. */
const Diff = Schema.StructWithRest(
  Schema.Struct({
    currentClientTimestamp: Schema.Number.annotate({ description: "Unix seconds." }),
    serverTimestamp: Schema.Number.annotate({
      description: "The `serverTimestamp` of the last diff; 0 for a first sync.",
    }),
  }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);

const ZenMoneyGroup = HttpApiGroup.make("zenmoney")
  .add(
    HttpApiEndpoint.post("diff", "/v8/diff/", {
      payload: Diff.annotate({
        description:
          "The changes the client sends: arrays of objects by entity name (`account`, `tag`, `transaction`, ...) and `deletion`.",
      }),
      success: Diff.annotate({
        description: "What changed here since `serverTimestamp`, by entity name.",
      }),
      error: [
        ...zenMoneyErrors,
        zenMoneyError(400, "A change ZenMoney would refuse (`validationError`)."),
      ],
    })
      .annotate(OpenApi.Summary, "Sync: send changes, get changes")
      .annotate(
        OpenApi.Description,
        "ZenMoney's sync protocol. The `Object-Count` header counts the objects in the answer.",
      ),
    HttpApiEndpoint.post("suggest", "/v8/suggest/", {
      payload: Schema.Unknown.annotate({
        description: "A transaction, or an array of them, without category or payee.",
      }),
      success: Schema.Unknown.annotate({
        description: "The same shape, with the suggested `tag`, `payee` and `merchant`.",
      }),
      error: zenMoneyErrors,
    }).annotate(OpenApi.Summary, "Suggest a category and a payee"),
    HttpApiEndpoint.post("receipt", "/parse_qr_code/", {
      payload: Schema.Struct({
        code: Schema.String.annotate({ description: "The text of the receipt's QR code." }),
      }),
      success: Schema.Record(Schema.String, Schema.Unknown).annotate({
        description: "The receipt: its shop, date, total and items.",
      }),
      error: [
        ...zenMoneyErrors,
        zenMoneyError(404, "No receipt for this code."),
        refusal(500, "invalid_request"),
      ],
    }).annotate(OpenApi.Summary, "Read a receipt by its QR code"),
  )
  .annotate(
    OpenApi.Description,
    "ZenMoney's API, answered as ZenMoney answers it, so ZenMoney's clients work against this server.",
  )
  .middleware(Bearer);

const TokenForm = Schema.Struct({
  grant_type: Schema.Literals(["authorization_code", "refresh_token"]),
  code: Schema.optionalKey(Schema.String),
  redirect_uri: Schema.optionalKey(Schema.String),
  code_verifier: Schema.optionalKey(Schema.String),
  refresh_token: Schema.optionalKey(Schema.String),
  client_id: Schema.optionalKey(Schema.String),
  client_secret: Schema.optionalKey(Schema.String),
}).pipe(HttpApiSchema.asFormUrlEncoded());

const Tokens = Schema.Struct({
  access_token: Schema.String,
  token_type: Schema.Literal("bearer"),
  expires_in: Schema.Number,
  refresh_token: Schema.optionalKey(Schema.String),
});

const OAuthError = Schema.Struct({ error: Schema.String });

const OAuthGroup = HttpApiGroup.make("oauth")
  .add(
    HttpApiEndpoint.get("authorize", "/oauth2/authorize/", {
      query: Schema.Struct({
        response_type: Schema.Literal("code"),
        client_id: Schema.String,
        redirect_uri: Schema.String,
        state: Schema.optionalKey(Schema.String),
        code_challenge: Schema.optionalKey(Schema.String),
        code_challenge_method: Schema.optionalKey(Schema.Literal("S256")),
      }),
      success: HttpApiSchema.Empty(302).annotate({
        description: "To the sign-in page, then back to `redirect_uri` with a code.",
      }),
      error: OAuthError.pipe(HttpApiSchema.status(400)),
    }).annotate(OpenApi.Summary, "Start a sign-in"),
    HttpApiEndpoint.post("token", "/oauth2/token/", {
      payload: TokenForm,
      success: Tokens,
      error: [
        OAuthError.pipe(HttpApiSchema.status(400)),
        OAuthError.pipe(HttpApiSchema.status(401)),
      ],
    }).annotate(OpenApi.Summary, "Exchange a code or a refresh token for tokens"),
    HttpApiEndpoint.post("revoke", "/oauth2/revoke/", {
      payload: Schema.Struct({ token: Schema.String, client_id: Schema.String }).pipe(
        HttpApiSchema.asFormUrlEncoded(),
      ),
      success: Schema.Struct({}),
      error: OAuthError.pipe(HttpApiSchema.status(400)),
    }).annotate(OpenApi.Summary, "Revoke a token"),
    HttpApiEndpoint.get("authorizationServer", "/.well-known/oauth-authorization-server", {
      success: Schema.Record(Schema.String, Schema.Unknown),
    }).annotate(OpenApi.Summary, "Read the authorization server's metadata (RFC 8414)"),
    HttpApiEndpoint.get("protectedResource", "/.well-known/oauth-protected-resource/mcp", {
      success: Schema.Record(Schema.String, Schema.Unknown),
    }).annotate(OpenApi.Summary, "Read the MCP endpoint's resource metadata (RFC 9728)"),
  )
  .annotate(
    OpenApi.Description,
    "OAuth 2.1 at ZenMoney's paths. A client is registered by an administrator, or names a client metadata document as its `client_id`.",
  );

const McpGroup = HttpApiGroup.make("mcp")
  .add(
    HttpApiEndpoint.post("mcp", "/mcp", {
      payload: Schema.Unknown.annotate({ description: "A JSON-RPC message." }),
      success: Schema.Unknown.annotate({ description: "The JSON-RPC answer." }),
      error: unauthorized,
    }).annotate(OpenApi.Summary, "Call ZenMoney's MCP tools"),
  )
  .annotate(OpenApi.Description, "The Model Context Protocol, over streamable HTTP.")
  .middleware(Bearer);

const ZenMoneyToken = Schema.NonEmptyString.annotate({
  description: "A ZenMoney access token. Used for this request, never stored or logged.",
});

const ourErrors = [
  refusal(400, "invalid_request"),
  refusal(401, "unauthorized"),
  refusal(405, "method_not_allowed"),
  refusal(413, "invalid_request"),
  refusal(429, "too_many_requests"),
  refusal(500, "internal_error"),
];

/** A member asked what only the main user of the account may do (docs/internals/shared-access.md). */
const mainUserOnly = refusal(403, "main_user_only");

const zenMoneyRunErrors = [
  ...ourErrors,
  mainUserOnly,
  refusal(
    422,
    "unknown_instrument",
    "invalid_zenmoney_data",
    "zenmoney_token_rejected",
    "zenmoney_rejected",
  ),
  refusal(502, "zenmoney_unavailable", "zenmoney_unexpected_response"),
];

const Counts = Schema.Record(Schema.String, Schema.Number);

const ImportGroup = HttpApiGroup.make("import")
  .add(
    HttpApiEndpoint.post("importZenMoney", "/v1/import/zenmoney", {
      payload: Schema.Struct({ token: ZenMoneyToken }),
      success: Schema.Struct({
        imported: Counts.annotate({ description: "Objects copied, by entity name." }),
      }),
      error: [
        ...zenMoneyRunErrors,
        refusal(409, "account_not_empty"),
        refusal(413, "zenmoney_account_too_large"),
      ],
    }).annotate(OpenApi.Summary, "Copy a ZenMoney account into this new account"),
    HttpApiEndpoint.post("syncZenMoney", "/v1/sync/zenmoney", {
      payload: Schema.Struct({
        token: ZenMoneyToken,
        dryRun: Schema.optionalKey(
          Schema.Boolean.annotate({ description: "Report what would change, and change nothing." }),
        ),
      }),
      success: Schema.Struct({
        dryRun: Schema.Boolean,
        pulled: Counts.annotate({ description: "Written here from ZenMoney, by entity name." }),
        pushed: Counts.annotate({ description: "Sent to ZenMoney, by entity name." }),
        skipped: Schema.Number,
      }),
      error: [...zenMoneyRunErrors, refusal(409, "not_linked")],
    }).annotate(OpenApi.Summary, "Sync both ways with the ZenMoney account imported from"),
    HttpApiEndpoint.get("export", "/v1/export", {
      success: Schema.Struct({
        format: Schema.Literal("aqmoney-backup"),
        version: Schema.Literal(1),
        exportedAt: Schema.String,
        entities: Schema.Record(Schema.String, Schema.Array(Schema.Unknown)).annotate({
          description:
            "The account's objects by entity name (`instrument`, `user`, `account`, `tag`, `merchant`, `reminder`, `reminderMarker`, `transaction`, `budget`), as `/v8/diff/` sends them.",
        }),
      }).annotate({
        description:
          "The whole account as one backup file, sent as an attachment: what the caller sees of it.",
      }),
      error: ourErrors,
    }).annotate(OpenApi.Summary, "Export the account as a backup file"),
    HttpApiEndpoint.post("importBackup", "/v1/import/backup", {
      payload: Schema.Unknown.annotate({
        description: "A backup file, as `GET /v1/export` writes it.",
      }),
      success: Schema.Struct({
        imported: Counts.annotate({ description: "Objects written, by entity name." }),
      }),
      error: [
        ...ourErrors,
        mainUserOnly,
        refusal(400, "invalid_backup"),
        refusal(409, "account_not_empty"),
        refusal(422, "unknown_instrument", "invalid_backup_data"),
      ],
    }).annotate(OpenApi.Summary, "Restore a backup file into this new account"),
  )
  .annotate(
    OpenApi.Description,
    "Moving accounts in and out: ZenMoney, and backup files. Ours, not ZenMoney's.",
  )
  .middleware(Bearer);

const notFound = refusal(404, "not_found");

const OldMember = Schema.Struct({
  id: Schema.Number.annotate({ description: "The member's ZenMoney user id." }),
  name: Schema.String,
  email: Schema.String,
  main: Schema.Boolean.annotate({ description: "The main user, who manages the others." }),
});

const MemberId = Schema.Struct({ id: Schema.String });

const MembersGroup = HttpApiGroup.make("members")
  .add(
    HttpApiEndpoint.get("members", "/v1/members", {
      success: Schema.Struct({
        user: Schema.Number.annotate({ description: "The caller's ZenMoney user id." }),
        members: Schema.Array(OldMember).annotate({ description: "The main user first." }),
      }),
      error: ourErrors,
    }).annotate(OpenApi.Summary, "List the users who share the account"),
    HttpApiEndpoint.post("addMember", "/v1/members", {
      payload: Schema.Struct({
        email: Schema.String,
        name: Schema.String,
        password: Schema.String,
      }),
      success: Schema.Struct({ id: Schema.Number }).pipe(HttpApiSchema.status(201)),
      error: [
        ...ourErrors,
        mainUserOnly,
        Schema.Struct({ error: Schema.Literal("sign_up_refused"), code: Schema.String }).pipe(
          HttpApiSchema.status(400),
        ),
      ],
    }).annotate(OpenApi.Summary, "Add a member with a login of their own"),
    HttpApiEndpoint.post("memberPassword", "/v1/members/:id/password", {
      params: MemberId,
      payload: Schema.Struct({ password: Schema.String }),
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, mainUserOnly, notFound, refusal(400, "password_refused")],
    }).annotate(OpenApi.Summary, "Set a member's password and end their sessions"),
    HttpApiEndpoint.delete("removeMember", "/v1/members/:id", {
      params: MemberId,
      payload: Schema.Struct({
        accounts: Schema.Literals(["general", "main", "archive"]).annotate({
          description:
            "What becomes of the member's personal accounts: made general, given to the main user, or made general and archived.",
        }),
      }),
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, mainUserOnly, notFound],
    }).annotate(OpenApi.Summary, "Remove a member; what they entered stays"),
  )
  .annotate(
    OpenApi.Description,
    "The users who share one account, as ZenMoney's family users do. Ours, not ZenMoney's.",
  )
  .middleware(Bearer);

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

const SavedSetup = Schema.Struct({
  backend: Schema.Literals(["zenmoney", "aqmoney"]).annotate({
    description: "Where the web app keeps the data: ZenMoney, or this server.",
  }),
  zenmoneyToken: ZenMoneyToken,
});

const webAppOnly = refusal(403, "web_app_only");

const SetupGroup = HttpApiGroup.make("setup")
  .add(
    HttpApiEndpoint.get("setup", "/v1/setup", {
      success: Schema.Struct({ setup: Schema.NullOr(SavedSetup) }),
      error: [...ourErrors, webAppOnly],
    }).annotate(OpenApi.Summary, "Read the caller's saved setup"),
    HttpApiEndpoint.put("saveSetup", "/v1/setup", {
      payload: SavedSetup,
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, webAppOnly],
    }).annotate(OpenApi.Summary, "Save the caller's setup, replacing the one kept"),
    HttpApiEndpoint.delete("forgetSetup", "/v1/setup", {
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, webAppOnly],
    }).annotate(OpenApi.Summary, "Delete the caller's saved setup"),
    HttpApiEndpoint.get("preferences", "/v1/preferences", {
      success: Schema.Struct({ preferences: Schema.Record(Schema.String, Schema.String) }),
      error: [...ourErrors, webAppOnly],
    }).annotate(OpenApi.Summary, "Read the caller's synced settings"),
    HttpApiEndpoint.put("savePreferences", "/v1/preferences", {
      payload: Schema.Record(Schema.String, Schema.String),
      success: HttpApiSchema.NoContent,
      error: [...ourErrors, webAppOnly],
    }).annotate(OpenApi.Summary, "Set some of the caller's synced settings"),
  )
  .annotate(
    OpenApi.Description,
    "What a user chose to keep so another device needs no ZenMoney token typed. Stored encrypted. Only the web app's OAuth tokens may call these.",
  )
  .middleware(Bearer);

export const Api = HttpApi.make("AqMoneyApi")
  .add(
    Health,
    NewAccountGroup,
    AccountGroup,
    DictionaryGroup,
    ZenMoneyGroup,
    OAuthGroup,
    McpGroup,
    ImportGroup,
    MembersGroup,
    SetupGroup,
  )
  .annotate(OpenApi.Title, "AqMoney API")
  .annotate(OpenApi.Version, "1.0.0")
  .annotate(
    OpenApi.Description,
    "A ZenMoney-compatible API, with import and ZenMoney sync of its own. Source: https://github.com/QaraLabs/aqmoney",
  );
