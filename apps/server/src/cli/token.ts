import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { Command, Flag } from "effect/cli";

import * as Auth from "../auth/Auth.ts";
import { dbFlag, withAdmin } from "./config.ts";

const createCommand = Command.make(
  "create",
  {
    db: dbFlag,
    email: Flag.String("email").pipe(Flag.withDescription("The user the token signs in as.")),
  },
  ({ db, email }) =>
    Effect.gen(function* () {
      const auth = yield* Auth.Auth;
      const { expiresAt, token } = yield* auth.createToken(email);
      // The token alone on standard output, for a script to capture. It is not stored in a form
      // that could be shown again.
      yield* Console.log(Redacted.value(token));
      yield* Console.error(
        `Shown once. It expires at ${expiresAt.toISOString()} if it is not used; ` +
          "while it is in use the server keeps moving that time forward.",
      );
    }).pipe(withAdmin(db)),
).pipe(
  Command.withDescription(
    "Print a new bearer token of a user, for a client of the ZenMoney-compatible API.",
  ),
);

export const tokenCommand = Command.make("token").pipe(
  Command.withDescription("Manage bearer tokens."),
  Command.withSubcommands([createCommand]),
);
