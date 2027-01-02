// The routes of an account (docs/internals/encryption.md). Everything that says something about a
// reader arrives sealed; nothing here could open it. Nothing logs a body, a token or an id.
import { createHash, timingSafeEqual } from "node:crypto";

import { fromFrames, toFrames } from "@aqmoney/engine/vault/frames.ts";
import { fromBase64, toBase64 } from "@aqmoney/engine/vault/primitives.ts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as AddressLimiter from "../auth/AddressLimiter.ts";
import * as RateLimiter from "../auth/RateLimiter.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Json from "../json/Json.ts";
import type * as Database from "../persistence/Database.ts";
import * as Receipts from "../receipts/Receipts.ts";
import * as Vaults from "./Vaults.ts";

/** No login has this id and secret. */
class Unauthorized extends Schema.TaggedError<Unauthorized>()("Unauthorized", {}) {}
class TooManyRequests extends Schema.TaggedError<TooManyRequests>()("TooManyRequests", {}) {}
class SignUpClosed extends Schema.TaggedError<SignUpClosed>()("SignUpClosed", {}) {}
class NotFound extends Schema.TaggedError<NotFound>()("NotFound", {}) {}

/** Base64url of whole bytes: one character alone is not a byte. */
const base64 = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^(?:[A-Za-z0-9_-]{4})*[A-Za-z0-9_-]{2,4}$/)),
);
/** At most this many characters of base64url, as bytes. */
const bytes = (length: number) =>
  base64.pipe(
    Schema.check(Schema.isMaxLength(length)),
    Schema.decodeTo(
      Schema.instanceOf(Uint8Array),
      SchemaTransformation.transform({
        decode: (text) => fromBase64(text),
        encode: (decoded) => toBase64(decoded),
      }),
    ),
  );
/** A sealed key or two with their numbers. */
const Keyring = bytes(8192);
/** What a login keeps under one name. */
const Kept = bytes(512 << 10);
/** A SHA-256. */
const Digest = bytes(43);
/** Derived ids are 22 characters; a vault's is a UUID. */
const Id = base64.pipe(Schema.check(Schema.isMinLength(20), Schema.isMaxLength(64)));
const Count = Schema.Number.pipe(Schema.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)));

const Login = Schema.Struct({ id: Id, secret: bytes(64) });
/** The names of what a login keeps: any other would be room for anything. */
const recordNames = ["settings", "setup"] as const;

const NewAccount = Schema.Struct({ vault: Id, member: Count, login: Login, keyring: Keyring });
const Invitation = Schema.Struct({
  member: Count,
  login: Login,
  keyring: Keyring,
  owner: Schema.Struct({ keyring: Keyring, replaces: Digest, head: Count }),
});
const EntryHeader = Schema.Struct({
  seq: Count,
  epoch: Count,
  copy: Schema.Boolean,
  prev: Schema.String.pipe(Schema.check(Schema.isMaxLength(64))),
});
const decodeEntry = Schema.decodeUnknownEffect(EntryHeader);
const Record = Schema.Struct({ version: Count, data: Kept });
const decodeRekey = Schema.decodeUnknownEffect(
  Schema.Struct({
    epoch: Count,
    keyring: Keyring,
    replaces: Digest,
    login: Schema.optionalKey(Login),
    records: Schema.optionalKey(
      Schema.Struct({ settings: Schema.optionalKey(Record), setup: Schema.optionalKey(Record) }),
    ),
    entry: Schema.optionalKey(EntryHeader),
    handovers: Schema.optionalKey(Schema.Record(Schema.String, Keyring)),
  }),
);
const Passkey = Schema.Struct({ id: Id, secret: bytes(64), key: Keyring, about: Keyring });
const ReceiptCode = Schema.Struct({ code: Schema.NonEmptyString });
/** The number of an entry in a query. */
const decodeSeq = Schema.decodeUnknownEffect(
  Schema.NumberFromString.pipe(Schema.check(Schema.isInt())),
);
const decodeName = Schema.decodeUnknownEffect(Schema.Literals(recordNames));

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status });
const noStore = { "Cache-Control": "no-store" };
const done = HttpServerResponse.empty({ status: 204 });
const json = (value: unknown) => HttpServerResponse.jsonUnsafe(value, { headers: noStore });

/** The log names the failure, never its content. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Account request failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

/** What a request is signed by, `Authorization: Bearer <id>.<secret>`, among what `find` finds by its id. */
const signedBy = Effect.fn("vaults.signedBy")(function* <A extends { readonly secret: Uint8Array }>(
  request: HttpServerRequest.HttpServerRequest,
  find: (id: string) => Effect.Effect<A | undefined, Database.DatabaseError>,
) {
  const match = /^bearer ([\w-]{1,64})\.([\w-]{1,128})$/i.exec(
    request.headers["authorization"] ?? "",
  );
  const [, id = "", secret = ""] = match ?? [];
  const found = id === "" ? undefined : yield* find(id);
  const given = createHash("sha256").update(secret).digest();
  if (
    found === undefined ||
    found.secret.length !== given.length ||
    !timingSafeEqual(found.secret, given)
  ) {
    return yield* new Unauthorized();
  }
  const limiter = yield* RateLimiter.RateLimiter;
  if (!(yield* limiter.allow(id))) {
    return yield* new TooManyRequests();
  }
  return found;
});

const authenticate = (request: HttpServerRequest.HttpServerRequest) =>
  Effect.flatMap(Vaults.Vaults, ({ login }) => signedBy(request, login));

interface Call {
  readonly request: HttpServerRequest.HttpServerRequest;
  /** The one frame a body of sealed bytes is. */
  readonly frame: Effect.Effect<
    { readonly header: unknown; readonly data: Uint8Array },
    ZenMoney.BodyTooLarge | ZenMoney.InvalidBody
  >;
}

type Services =
  | Vaults.Vaults
  | Receipts.Receipts
  | RateLimiter.RateLimiter
  | AddressLimiter.AddressLimiter
  | ServerConfig.ServerConfig
  | HttpRouter.RouteContext;

type Failure =
  | ZenMoney.BodyTooLarge
  | ZenMoney.InvalidBody
  | Schema.SchemaError
  | Database.DatabaseError
  | Unauthorized
  | TooManyRequests
  | SignUpClosed
  | NotFound
  | Receipts.NotAReceipt
  | Receipts.ReceiptNotFound
  | Receipts.ReceiptFailed
  | Vaults.Taken
  | Vaults.Behind
  | Vaults.LoginGone
  | Vaults.VaultFull
  | Vaults.OwnerOnly;

type Handler = (
  call: Call,
) => Effect.Effect<HttpServerResponse.HttpServerResponse, Failure, Services>;

/** An account of the largest size the server keeps, and its frame. */
const maxFrame = 33 << 20;

const route = (path: HttpRouter.PathInput, handlers: { readonly [method: string]: Handler }) =>
  // Every method, so the CORS middleware meets the preflight.
  HttpRouter.add(
    "*",
    path,
    Effect.fnUntraced(
      function* (request: HttpServerRequest.HttpServerRequest) {
        const handler = handlers[request.method];
        if (handler === undefined) {
          return refusal(405, "method_not_allowed");
        }
        return yield* handler({
          request,
          frame: Effect.flatMap(ZenMoney.readBytes(request, maxFrame), (bytes) => {
            const frames = fromFrames(bytes);
            const [frame] = frames ?? [];
            return frame === undefined || frames?.length !== 1
              ? Effect.fail(new ZenMoney.InvalidBody())
              : Effect.succeed(frame);
          }),
        });
      },
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
        LoginGone: () => Effect.succeed(refusal(401, "unauthorized")),
        TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
        SignUpClosed: () => Effect.succeed(refusal(403, "sign_up_closed")),
        OwnerOnly: () => Effect.succeed(refusal(403, "owner_only")),
        NotFound: () => Effect.succeed(refusal(404, "not_found")),
        NotAReceipt: () => Effect.succeed(refusal(404, "not_found")),
        ReceiptNotFound: () => Effect.succeed(refusal(404, "not_found")),
        // Never the code: it names a purchase.
        ReceiptFailed: ({ reason }) =>
          Effect.as(
            Effect.logError("Receipt failed", { reason }),
            refusal(502, "receipt_unavailable"),
          ),
        Taken: () => Effect.succeed(refusal(409, "taken")),
        Behind: () => Effect.succeed(refusal(409, "behind")),
        VaultFull: () => Effect.succeed(refusal(413, "account_too_large")),
        BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
        InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
        SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
        DatabaseError: (error) => internal(error._tag, error.operation),
      }),
      Effect.catchCause((cause) => {
        const defect = Cause.squash(cause);
        return internal(defect instanceof Error ? defect.name : "defect");
      }),
    ),
  );

/** The record a path names. */
const named = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const login = yield* authenticate(request);
  const { name } = yield* HttpRouter.params;
  return { login, name: yield* decodeName(name) };
});

export const layerRoutes = Layer.mergeAll(
  route("/v1/accounts", {
    POST: Effect.fnUntraced(function* ({ request }) {
      const { signUp } = yield* ServerConfig.ServerConfig;
      if (!signUp) {
        return yield* new SignUpClosed();
      }
      const addresses = yield* AddressLimiter.AddressLimiter;
      if (!(yield* addresses.allow(request, "signUp"))) {
        return yield* new TooManyRequests();
      }
      const { keyring, login, member, vault } = yield* ZenMoney.readAs(request, NewAccount);
      const vaults = yield* Vaults.Vaults;
      yield* vaults.create(vault, member, { ...login, keyring });
      return HttpServerResponse.empty({ status: 201 });
    }),
  }),
  route("/v1/account", {
    GET: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const vaults = yield* Vaults.Vaults;
      const { epoch, handover, keyring, members } = yield* vaults.account(login);
      return json({
        member: login.member,
        owner: login.owner,
        epoch,
        members,
        keyring: toBase64(keyring),
        handover: handover && toBase64(handover),
      });
    }),
    PUT: Effect.fnUntraced(function* ({ frame, request }) {
      const login = yield* authenticate(request);
      const { data, header } = yield* frame;
      const {
        entry,
        epoch: opens,
        handovers = {},
        keyring,
        login: next,
        records = {},
        replaces,
      } = yield* decodeRekey(header);
      if (entry !== undefined && (!entry.copy || data.length === 0)) {
        return yield* new ZenMoney.InvalidBody();
      }
      const vaults = yield* Vaults.Vaults;
      yield* vaults.rekey(login, {
        keyring,
        replaces,
        opens,
        ...(next && { credentials: { login: next, records: new Map(Object.entries(records)) } }),
        ...(entry && {
          epoch: {
            copy: { ...entry, data },
            handovers: new Map(
              Object.entries(handovers).map(([member, sealed]) => [Number(member), sealed]),
            ),
          },
        }),
      });
      return done;
    }),
    DELETE: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const head = new URL(request.url, "http://server").searchParams.get("head");
      const vaults = yield* Vaults.Vaults;
      yield* vaults.remove(login, head === null ? undefined : yield* decodeSeq(head));
      return done;
    }),
  }),
  route("/v1/logins", {
    POST: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const invitation = yield* ZenMoney.readAs(request, Invitation);
      const { keyring, login: theirs, member, owner } = invitation;
      const vaults = yield* Vaults.Vaults;
      yield* vaults.invite(login, member, { ...theirs, keyring }, owner);
      return HttpServerResponse.empty({ status: 201 });
    }),
  }),
  route("/v1/vault", {
    GET: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const url = new URL(request.url, "http://server");
      const after = yield* decodeSeq(url.searchParams.get("after") ?? "0");
      const vaults = yield* Vaults.Vaults;
      const { entries, epoch, head } = yield* vaults.read(login, after);
      const now = yield* Clock.currentTimeMillis;
      const body = toFrames([
        // The time dates what the devices write: theirs may be wrong.
        { header: { head, epoch, now }, data: new Uint8Array(0) },
        ...entries.map(({ parts, ...header }) => ({ header, data: parts })),
      ]);
      return HttpServerResponse.uint8Array(body, {
        contentType: "application/octet-stream",
        headers: noStore,
      });
    }),
    POST: Effect.fnUntraced(function* ({ frame, request }) {
      const login = yield* authenticate(request);
      const { data, header } = yield* frame;
      const entry = yield* decodeEntry(header);
      if (data.length === 0) {
        return yield* new ZenMoney.InvalidBody();
      }
      const vaults = yield* Vaults.Vaults;
      yield* vaults.append(login, { ...entry, data });
      return done;
    }),
  }),
  // Its content passes through: the operators answer no browser. The code is neither kept nor logged.
  route("/v1/receipts", {
    POST: Effect.fnUntraced(function* ({ request }) {
      yield* authenticate(request);
      const { code } = yield* ZenMoney.readAs(request, ReceiptCode);
      const receipts = yield* Receipts.Receipts;
      return HttpServerResponse.text(Json.stringify(yield* receipts.byCode(code)), {
        contentType: "application/json; charset=utf-8",
        headers: noStore,
      });
    }),
  }),
  // Signed by the passkey, for a device that does not have the account key yet.
  route("/v1/passkey", {
    GET: Effect.fnUntraced(function* ({ request }) {
      const vaults = yield* Vaults.Vaults;
      const { key } = yield* signedBy(request, vaults.passkey);
      return json({ key: toBase64(key) });
    }),
  }),
  route("/v1/passkeys", {
    GET: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const vaults = yield* Vaults.Vaults;
      const passkeys = yield* vaults.passkeys(login);
      return json({
        passkeys: passkeys.map(({ about, id }) => ({ id, about: toBase64(about) })),
      });
    }),
    POST: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const passkey = yield* ZenMoney.readAs(request, Passkey);
      const vaults = yield* Vaults.Vaults;
      yield* vaults.addPasskey(login, passkey);
      return HttpServerResponse.empty({ status: 201 });
    }),
  }),
  route("/v1/passkeys/:id", {
    DELETE: Effect.fnUntraced(function* ({ request }) {
      const login = yield* authenticate(request);
      const { id = "" } = yield* HttpRouter.params;
      const vaults = yield* Vaults.Vaults;
      yield* vaults.removePasskey(login, id);
      return done;
    }),
  }),
  route("/v1/records/:name", {
    GET: Effect.fnUntraced(function* ({ request }) {
      const { login, name } = yield* named(request);
      const vaults = yield* Vaults.Vaults;
      const record = yield* vaults.record(login, name);
      return record === undefined
        ? yield* new NotFound()
        : json({ version: record.version, data: toBase64(record.data) });
    }),
    PUT: Effect.fnUntraced(function* ({ request }) {
      const { login, name } = yield* named(request);
      const { data, version } = yield* ZenMoney.readAs(request, Record);
      const vaults = yield* Vaults.Vaults;
      return json({ version: yield* vaults.saveRecord(login, name, version, data) });
    }),
    DELETE: Effect.fnUntraced(function* ({ request }) {
      const { login, name } = yield* named(request);
      const vaults = yield* Vaults.Vaults;
      yield* vaults.removeRecord(login, name);
      return done;
    }),
  }),
);
