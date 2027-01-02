import { createHash, randomBytes, randomUUID } from "node:crypto";

import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import * as authSchema from "../persistence/schema/auth.ts";
import { objects } from "../persistence/schema/documents.ts";
import * as ClientMetadata from "./ClientMetadata.ts";
import { authOptions, mcpResource, minPasswordLength } from "./options.ts";

/** A signed-in better-auth user, as far as the rest of the server needs one. */
export interface AuthUser {
  readonly id: string;
  readonly email: string;
  /** ISO 4217 code of the main currency. */
  readonly currency: string;
  /** ISO 3166-1 alpha-2 code. */
  readonly countryCode: string | null;
}

/** What a sign-up takes, from the web app's form or from `user create`. */
export interface NewUser {
  readonly email: string;
  readonly name: string;
  readonly password: Redacted.Redacted<string>;
  /** ISO 4217 code of the main currency. */
  readonly currency: string;
  /** ISO 3166-1 alpha-2 code. */
  readonly countryCode: string | undefined;
}

/** A session token and the time it stops working if it is never used. */
export interface Token {
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

/** better-auth refused a sign-up; `code` is its error code, such as `PASSWORD_TOO_SHORT`. */
export class SignUpRefused extends Schema.TaggedError<SignUpRefused>()("SignUpRefused", {
  code: Schema.String,
}) {
  override get message(): string {
    return `The sign-up was refused: ${this.code}`;
  }
}

/** The new password is too short or too long. */
export class PasswordRefused extends Schema.TaggedError<PasswordRefused>()("PasswordRefused", {}) {
  override get message(): string {
    return `The password must be ${minPasswordLength} to 128 characters long`;
  }
}

/** No user signed up with this email. */
export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {}) {
  override get message(): string {
    return "No user has this email";
  }
}

/** The registration of an OAuth client was refused: a redirect URI the provider does not take. */
export class ClientRefused extends Schema.TaggedError<ClientRefused>()("ClientRefused", {
  /** The provider's words: they name the redirect URI, never a secret. */
  reason: Schema.String,
}) {
  override get message(): string {
    return `The OAuth client was refused: ${this.reason}`;
  }
}

/** A verified bearer token's user and, for an OAuth access token, the client it was issued to. */
export interface TokenInfo {
  readonly user: AuthUser;
  readonly clientId: string | undefined;
}

export class Auth extends Context.Service<
  Auth,
  {
    /**
     * Answers a request to one of better-auth's endpoints under /api/auth. None is served: only
     * oauth/OAuth.ts calls them, behind its own pages and limits.
     */
    readonly handle: (request: Request) => Effect.Effect<Response>;
    /**
     * Signs a user up as better-auth's endpoint does, with its validation, and leaves them signed
     * out. Their ZenMoney user is created at their first API call, as after any sign-up.
     */
    readonly createUser: (user: NewUser) => Effect.Effect<void, SignUpRefused>;
    /** Gives the user a new password and ends every session and OAuth token they have. */
    readonly setPassword: (
      email: string,
      password: Redacted.Redacted<string>,
    ) => Effect.Effect<void, UserNotFound | PasswordRefused>;
    /** The user with this email and password; undefined when there is none. */
    readonly verify: (
      email: string,
      password: Redacted.Redacted<string>,
    ) => Effect.Effect<AuthUser | undefined>;
    /**
     * Deletes a login with its sessions and OAuth tokens. Its ZenMoney user must be gone first
     * (users/Members.ts): nothing else refers to a login.
     */
    readonly deleteUser: (id: string) => Effect.Effect<void>;
    /** Forgets what is remembered of users whose rows were deleted elsewhere. */
    readonly forgetUsers: (ids: ReadonlyArray<string>) => Effect.Effect<void>;
    /**
     * A new session of the user with this email, for a client that cannot sign in: its token is
     * a bearer token of the ZenMoney-compatible API. It lives as a signed-in session does: until
     * `expiresAt`, moved forward while the token is in use.
     */
    readonly createToken: (email: string) => Effect.Effect<Token, UserNotFound>;
    /** The user who signed up with this email, for a command that acts for them. */
    readonly userByEmail: (email: string) => Effect.Effect<AuthUser, UserNotFound>;
    /**
     * The user and OAuth client (if any) a bearer token stands for, in one lookup: an OAuth access
     * token or a live session. Undefined for any other token.
     */
    readonly tokenInfo: (token: string) => Effect.Effect<TokenInfo | undefined>;
    /**
     * The user a bearer token stands for: the token of a live session, or an OAuth access token
     * a client was given for that user. Undefined for any other token.
     */
    readonly tokenUser: (token: string) => Effect.Effect<AuthUser | undefined>;
    /**
     * The client an OAuth access token was given to. Undefined for any other token, a session's
     * included.
     */
    readonly tokenClient: (token: string) => Effect.Effect<string | undefined>;
    /**
     * Registers an OAuth client for the authorization code and refresh token grants. A
     * confidential client's secret is returned here once and never again.
     */
    readonly createClient: (client: {
      readonly name: string;
      readonly redirectUris: ReadonlyArray<string>;
      /** A client that cannot keep a secret: it gets none and relies on PKCE. */
      readonly public: boolean;
    }) => Effect.Effect<
      { readonly id: string; readonly secret: string | undefined },
      ClientRefused
    >;
  }
>()("aqmoney/server/auth/Auth") {}

const refusalReason = Schema.decodeUnknownOption(
  Schema.Struct({ body: Schema.Struct({ error_description: Schema.String }) }),
);

/** In-memory token cache limits: short TTL, bounded entries, keyed by SHA-256 (never raw tokens). */
const tokenCacheTtlMs = 60_000;
const maxCachedTokens = 2048;
const tokenDigest = (token: string) => createHash("sha256").update(token).digest("base64url");

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const clientMetadata = yield* ClientMetadata.ClientMetadata;
  // The tables better-auth reads exist only once Database has migrated.
  const database = yield* Database.Database;
  const dataVersion = yield* Database.DataVersion;

  // The one resource (RFC 8707) a token may be asked for, which the provider looks up by its
  // identifier.
  yield* database
    .insert(authSchema.oauthResource)
    .values({
      id: randomUUID(),
      identifier: mcpResource(config.publicUrl),
      name: "AqMoney MCP",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .pipe(Effect.orDie);

  const db = yield* Database.AuthDatabase;

  const registrationToken = randomBytes(32).toString("base64url");
  const options = authOptions({
    fetchClientMetadata: clientMetadata.fetch,
    registrationToken,
  });

  const auth = betterAuth({
    ...options,
    baseURL: config.publicUrl,
    secret: Redacted.value(config.authSecret),
    trustedOrigins: [...config.webOrigins],
    database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
    databaseHooks: {
      user: {
        create: {
          // A currency is usable once it has an instrument, which it gets with its first exchange
          // rate (dictionary/Dictionary.ts). Refused here, so nobody signs up into an account
          // that cannot sync.
          before: async (user) => {
            const instruments = await db
              .select({ id: objects.id })
              .from(objects)
              .where(
                and(
                  eq(objects.space, 0),
                  eq(objects.kind, "instrument"),
                  eq(
                    sql`${objects.data}->>'$.shortTitle'`,
                    user["currency"] ?? options.user.additionalFields.currency.defaultValue,
                  ),
                ),
              );
            if (instruments.length === 0) {
              throw new APIError("SERVICE_UNAVAILABLE", {
                code: "CURRENCY_UNAVAILABLE",
                message: "No exchange rate for this currency yet",
              });
            }
          },
        },
      },
    },
  });

  const tokenCache = new Map<string, { readonly info: TokenInfo; readonly until: number }>();
  let lastDataVersion = yield* dataVersion.current;

  const syncDataVersion = Effect.map(dataVersion.current, (current) => {
    if (current !== lastDataVersion) {
      lastDataVersion = current;
      tokenCache.clear();
    }
  });

  const evictUserTokens = (userId: string) => {
    for (const [key, entry] of tokenCache) {
      if (entry.info.user.id === userId) {
        tokenCache.delete(key);
      }
    }
  };

  const cacheToken = (key: string, info: TokenInfo, until: number) => {
    if (tokenCache.size >= maxCachedTokens && !tokenCache.has(key)) {
      const oldest = tokenCache.keys().next().value;
      if (oldest !== undefined) {
        tokenCache.delete(oldest);
      }
    }
    tokenCache.set(key, { info, until });
  };

  const tokenInfo = Effect.fn("Auth.tokenInfo")(function* (token: string) {
    yield* syncDataVersion;
    const now = yield* Clock.currentTimeMillis;
    const key = tokenDigest(token);
    const cached = tokenCache.get(key);
    if (cached !== undefined) {
      if (now < cached.until) {
        return cached.info;
      }
      tokenCache.delete(key);
    }
    // Check OAuth access tokens first (almost every browser and MCP request uses one), then fall
    // back to bearer sessions (`token create`).
    const resolved = yield* Effect.promise(async () => {
      const { userId, clientId } = await auth.api.oauthAccessTokenUser({ body: { token } });
      if (userId !== null) {
        const [user] = await db
          .select({
            id: authSchema.user.id,
            email: authSchema.user.email,
            currency: authSchema.user.currency,
            countryCode: authSchema.user.countryCode,
          })
          .from(authSchema.user)
          .where(eq(authSchema.user.id, userId));
        return user === undefined
          ? undefined
          : {
              info: {
                user,
                clientId: typeof clientId === "string" ? clientId : undefined,
              },
              until: now + tokenCacheTtlMs,
            };
      }
      // Only this header: a session cookie is not a token of the ZenMoney-compatible API.
      const session = await auth.api.getSession({
        headers: new Headers({ authorization: `Bearer ${token}` }),
      });
      if (session === null) {
        return undefined;
      }
      const expiresAt = session.session.expiresAt.getTime();
      return {
        info: {
          user: {
            id: session.user.id,
            email: session.user.email,
            currency: session.user.currency,
            countryCode: session.user.countryCode ?? null,
          },
          clientId: undefined,
        },
        until: Math.min(now + tokenCacheTtlMs, expiresAt),
      };
    });
    if (resolved !== undefined && resolved.until > now) {
      cacheToken(key, resolved.info, resolved.until);
    }
    return resolved?.info;
  });

  return Auth.of({
    // better-auth answers its own failures as responses; a rejection here is a defect.
    handle: (request) =>
      Effect.promise(() => auth.handler(request)).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            const { pathname } = new URL(request.url);
            if (pathname.endsWith("/oauth2/revoke") || pathname.endsWith("/sign-out")) {
              tokenCache.clear();
            }
          }),
        ),
      ),
    tokenInfo,
    tokenUser: (token) => Effect.map(tokenInfo(token), (info) => info?.user),
    tokenClient: (token) => Effect.map(tokenInfo(token), (info) => info?.clientId),
    userByEmail: Effect.fn("Auth.userByEmail")(function* (email: string) {
      const [user] = yield* Effect.promise(() =>
        db
          .select({
            id: authSchema.user.id,
            email: authSchema.user.email,
            currency: authSchema.user.currency,
            countryCode: authSchema.user.countryCode,
          })
          .from(authSchema.user)
          // Emails are stored in lower case.
          .where(eq(authSchema.user.email, email.toLowerCase())),
      );
      return user ?? (yield* new UserNotFound());
    }),
    createClient: (client) =>
      Effect.tryPromise({
        try: () =>
          auth.api.registerOAuthClient({
            headers: new Headers({ authorization: `Bearer ${registrationToken}` }),
            body: {
              client_name: client.name,
              redirect_uris: [...client.redirectUris],
              // One method per client is all the provider takes; OAuth.ts turns a Basic header
              // into this one, so a client may use either, as with ZenMoney.
              token_endpoint_auth_method: client.public ? "none" : "client_secret_post",
              grant_types: ["authorization_code", "refresh_token"],
            },
          }),
        catch: (cause) => cause,
      }).pipe(
        Effect.map((created) => ({ id: created.client_id, secret: created.client_secret })),
        Effect.catch((error) => {
          // By name: the provider throws the APIError of its own copy of better-call.
          if (!(error instanceof Error) || error.name !== "APIError") {
            return Effect.die(error);
          }
          return Effect.fail(
            new ClientRefused({
              reason: Option.match(refusalReason(error), {
                onNone: () => "the provider refused the client",
                onSome: (refusal) => refusal.body.error_description,
              }),
            }),
          );
        }),
      ),
    createUser: Effect.fn("Auth.createUser")(function* (user: NewUser) {
      const { countryCode } = user;
      const body = {
        email: user.email,
        name: user.name,
        password: Redacted.value(user.password),
        currency: user.currency,
      };
      const { token } = yield* Effect.tryPromise({
        try: () =>
          auth.api.signUpEmail({
            body: countryCode === undefined ? body : { ...body, countryCode },
          }),
        catch: (cause) => cause,
      }).pipe(
        // The code only: a message may quote what was sent. Anything else is a defect.
        Effect.catch((error) =>
          error instanceof APIError
            ? Effect.fail(new SignUpRefused({ code: error.body?.code ?? String(error.status) }))
            : Effect.die(error),
        ),
      );
      // A sign-up signs in. Nobody holds this session, so it does not stay.
      if (token !== null) {
        yield* Effect.promise(async () =>
          (await auth.$context).internalAdapter.deleteSession(token),
        );
      }
    }),
    setPassword: Effect.fn("Auth.setPassword")(function* (email, password) {
      const text = Redacted.value(password);
      if (text.length < minPasswordLength || text.length > 128) {
        return yield* new PasswordRefused();
      }
      const found = yield* Effect.promise(async () => {
        const { internalAdapter, password: passwords } = await auth.$context;
        const user = (await internalAdapter.findUserByEmail(email.toLowerCase()))?.user;
        if (user === undefined) {
          return false;
        }
        await internalAdapter.updatePassword(user.id, await passwords.hash(text));
        await internalAdapter.deleteUserSessions(user.id);
        const { oauthAccessToken, oauthRefreshToken } = authSchema;
        await db.delete(oauthAccessToken).where(eq(oauthAccessToken.userId, user.id));
        await db.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, user.id));
        evictUserTokens(user.id);
        return true;
      });
      if (!found) {
        return yield* new UserNotFound();
      }
    }),
    verify: (email, password) =>
      Effect.promise(async () => {
        const { internalAdapter, password: passwords } = await auth.$context;
        const found = await internalAdapter.findUserByEmail(email.trim().toLowerCase(), {
          includeAccounts: true,
        });
        const hash = found?.accounts.find(
          ({ providerId }) => providerId === "credential",
        )?.password;
        if (!hash || !(await passwords.verify({ hash, password: Redacted.value(password) }))) {
          return undefined;
        }
        const [user] = await db
          .select({
            id: authSchema.user.id,
            email: authSchema.user.email,
            currency: authSchema.user.currency,
            countryCode: authSchema.user.countryCode,
          })
          .from(authSchema.user)
          .where(eq(authSchema.user.email, email.trim().toLowerCase()));
        return user;
      }),
    deleteUser: (id) =>
      Effect.promise(async () => {
        const { internalAdapter } = await auth.$context;
        await internalAdapter.deleteUserSessions(id);
        // The OAuth tokens and the password go with the row (persistence/schema/auth.ts cascades).
        await db.delete(authSchema.user).where(eq(authSchema.user.id, id));
        evictUserTokens(id);
      }),
    forgetUsers: (ids) => Effect.sync(() => ids.forEach(evictUserTokens)),
    createToken: Effect.fn("Auth.createToken")(function* (email: string) {
      const session = yield* Effect.promise(async () => {
        const { internalAdapter } = await auth.$context;
        // Emails are stored in lower case.
        const found = await internalAdapter.findUserByEmail(email.toLowerCase());
        return found === null ? undefined : internalAdapter.createSession(found.user.id);
      });
      if (session === undefined) {
        return yield* new UserNotFound();
      }
      return { token: Redacted.make(session.token), expiresAt: session.expiresAt };
    }),
  });
});

export const layer = Layer.effect(Auth, make);
