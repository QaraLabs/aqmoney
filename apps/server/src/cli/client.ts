import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { Command, Flag } from "effect/cli";

import * as Auth from "../auth/Auth.ts";
import { dbFlag, withAdmin } from "./config.ts";

const createCommand = Command.make(
  "create",
  {
    db: dbFlag,
    name: Flag.String("name").pipe(Flag.withDescription("What the consent page calls the app.")),
    redirectUris: Flag.String("redirect-uri").pipe(
      Flag.withDescription(
        "Where the app receives the code; repeat for more. https, or for a native app http on loopback or a private scheme.",
      ),
      Flag.atLeast(1),
    ),
    public: Flag.Boolean("public").pipe(
      Flag.withDescription("An app that cannot keep a secret: it gets none and relies on PKCE."),
      Flag.withDefault(false),
    ),
  },
  ({ db, name, redirectUris, public: isPublic }) =>
    Effect.gen(function* () {
      const auth = yield* Auth.Auth;
      const created = yield* auth.createClient({ name, redirectUris, public: isPublic });
      yield* Console.log(`client_id: ${created.id}`);
      // Shown once: it is kept encrypted under AQMONEY_AUTH_SECRET, which must be the one
      // `serve` runs with.
      if (created.secret !== undefined) {
        yield* Console.log(`client_secret: ${created.secret}`);
      }
    }).pipe(withAdmin(db)),
).pipe(
  Command.withDescription(
    "Register an OAuth client and print its id and, unless it is public, its secret, once.",
  ),
);

export const clientCommand = Command.make("client").pipe(
  Command.withDescription("OAuth clients: the third-party apps that may ask for access."),
  Command.withSubcommands([createCommand]),
);
