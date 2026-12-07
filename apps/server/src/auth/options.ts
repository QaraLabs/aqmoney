import type { BetterAuthOptions } from "better-auth";
import { bearer } from "better-auth/plugins/bearer";
import * as Schema from "effect/Schema";

import { countries, currencies } from "../dictionary/iso.ts";

/**
 * The better-auth options that decide its tables and endpoints. Kept apart from the instance so
 * the CLI config (auth.config.ts) reads the same ones: after a change here, regenerate
 * src/persistence/schema/auth.ts and write a migration.
 */
export const authOptions = {
  basePath: "/api/auth",
  emailAndPassword: { enabled: true },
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
  // A session token sent as `Authorization: Bearer` is the token of the ZenMoney-compatible API.
  plugins: [bearer()],
  // Finance data stays here: better-auth reports usage to its own servers unless told not to.
  telemetry: { enabled: false },
} satisfies BetterAuthOptions;
