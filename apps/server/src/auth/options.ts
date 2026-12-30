import { timingSafeEqual } from "node:crypto";

import { cimd } from "@better-auth/cimd";
import { getOAuthProviderApi, oauthProvider } from "@better-auth/oauth-provider";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { bearer } from "better-auth/plugins/bearer";
import * as Schema from "effect/Schema";

import { countries, currencies } from "../dictionary/iso.ts";

/** The only scope ZenMoney offers (probe 228). */
export const oauthScope = "all";

/**
 * better-auth's provider hands out a refresh token only with this scope, and ZenMoney's clients
 * never ask for it: OAuth.ts adds it on the way in, and no answer shows it.
 */
export const refreshScope = "offline_access";

// Lifetimes in seconds. ZenMoney's are not known (docs/protocol/unknowns.md); these are ours.
const accessTokenTtl = 24 * 60 * 60;
const refreshTokenTtl = 90 * 24 * 60 * 60;
const codeTtl = 10 * 60;

/** Characters in a password, at least. There is no second factor. */
export const minPasswordLength = 10;

/** Our own pages, where the provider sends a browser that has to sign in or to agree. */
export const loginPage = "/oauth2/login";
export const signUpPage = "/oauth2/signup";
export const consentPage = "/oauth2/consent";

/** The resource (RFC 8707) tokens may be asked for: the MCP server's URL. */
export const mcpResource = (publicUrl: string): string => `${publicUrl}/mcp`;

const sameText = (left: string, right: string): boolean => {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * The better-auth options that decide its tables and endpoints. Kept apart from the instance so
 * the CLI config (auth.config.ts) reads the same ones: after a change here, regenerate
 * src/persistence/schema/auth.ts and write a migration.
 */
export const authOptions = (settings: {
  /** Fetches client ID metadata documents, and only from the public internet. */
  readonly fetchClientMetadata: ClientMetadataResourceFetch;
  /** What registers an OAuth client: known to this process alone (Auth.createClient). */
  readonly registrationToken: string;
}) => {
  // OAuth 2.1 for third-party apps. Its endpoints live under /api/auth and are not served there
  // (auth/http.ts): ZenMoney's paths and answers are put in front of them by oauth/OAuth.ts.
  const provider = oauthProvider({
    loginPage,
    consentPage,
    scopes: [oauthScope, refreshScope],
    grantTypes: ["authorization_code", "refresh_token"],
    // Access tokens are opaque and looked up, as session tokens are: no signing keys to keep.
    // The price is that a client secret is stored encrypted under the auth secret and not
    // hashed, which the provider only allows with its JWT plugin. Tokens are stored hashed.
    disableJwtPlugin: true,
    accessTokenExpiresIn: accessTokenTtl,
    refreshTokenExpiresIn: refreshTokenTtl,
    codeExpiresIn: codeTtl,
    // Every client may ask for the one resource there is, which Auth.ts records: the provider
    // would write it while it starts, when the database may be busy with its own start.
    enforcePerClientResources: false,
    // The pages name the client before anyone has signed in.
    allowPublicClientPrelogin: true,
    // Registration is the provider's own, open to the one caller that holds the token. A native
    // app's redirect URI (loopback or a private scheme) makes the client a native one.
    allowDynamicClientRegistration: true,
    validateInitialAccessToken: ({ initialAccessToken }) =>
      sameText(initialAccessToken, settings.registrationToken) ? {} : false,
    clientRegistrationDefaultApplicationType: "infer",
  });

  /** For Auth: the user and the client an OAuth access token stands for. */
  const accessTokens = {
    id: "aqmoney-access-tokens",
    endpoints: {
      oauthAccessTokenUser: createAuthEndpoint(
        "/oauth2/access-token-user",
        {
          method: "POST",
          body: Schema.toStandardSchemaV1(Schema.Struct({ token: Schema.String })),
          // Callable as `auth.api.oauthAccessTokenUser` only: it has no route.
          metadata: { SERVER_ONLY: true },
        },
        async (ctx) => {
          try {
            const { sub, client_id } = await getOAuthProviderApi(
              ctx,
              provider.options,
            ).requireActiveAccessToken(ctx.body.token);
            return { userId: sub ?? null, clientId: client_id ?? null };
          } catch (error) {
            // An unknown, expired or revoked token; anything else is a failure of ours. By name:
            // the provider throws the APIError of its own copy of better-call.
            if (error instanceof Error && error.name === "APIError") {
              return { userId: null, clientId: null };
            }
            throw error;
          }
        },
      ),
    },
  } satisfies BetterAuthPlugin;

  return {
    basePath: "/api/auth",
    emailAndPassword: { enabled: true, minPasswordLength },
    // It knows no caller's address here and would count all of them as one, so that anyone could
    // use up everyone's sign-ins. auth/AddressLimiter.ts and oauth/OAuth.ts have the limits.
    rateLimit: { enabled: false },
    user: {
      // What the ZenMoney user is created from at the first authenticated API call (users/Users.ts).
      additionalFields: {
        /** ISO 4217 code of the main currency. */
        currency: {
          type: "string",
          defaultValue: "USD",
          validator: {
            input: Schema.toStandardSchemaV1(
              Schema.Literals(currencies.map((currency) => currency.code)),
            ),
          },
        },
        /** ISO 3166-1 alpha-2 code. */
        countryCode: {
          type: "string",
          required: false,
          validator: {
            input: Schema.toStandardSchemaV1(
              Schema.Literals(countries.map((country) => country.alpha2)),
            ),
          },
        },
      },
    },
    plugins: [
      // A session token sent as `Authorization: Bearer` is the token of the ZenMoney-compatible API.
      bearer(),
      provider,
      // A client_id that is an https URL names a document describing the client.
      cimd({
        fetchClientMetadataResource: settings.fetchClientMetadata,
        metadataRevalidationInterval: "24h",
      }),
      accessTokens,
    ],
    // Finance data stays here: better-auth reports usage to its own servers unless told not to.
    telemetry: { enabled: false },
    logger: { disabled: true },
  } satisfies BetterAuthOptions;
};
