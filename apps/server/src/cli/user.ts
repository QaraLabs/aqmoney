import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import { Command, Flag, Prompt } from "effect/cli";

import * as Auth from "../auth/Auth.ts";
import { dbFlag, withAdmin } from "./config.ts";

/** Standard input ended before a line of it was read. */
export class PasswordMissing extends Schema.TaggedError<PasswordMissing>()("PasswordMissing", {}) {
  override get message(): string {
    return "No password: set AQMONEY_PASSWORD or send it as the first line of standard input";
  }
}

/**
 * AQMONEY_PASSWORD, else a hidden prompt at a terminal, else the first line of standard input.
 * Never a flag: a flag would show the password in the process list.
 */
const readPassword = Effect.gen(function* () {
  const fromEnvironment = yield* Config.option(Config.Redacted("AQMONEY_PASSWORD"));
  if (Option.isSome(fromEnvironment)) {
    return fromEnvironment.value;
  }
  const stdio = yield* Stdio.Stdio;
  if (yield* stdio.stdinIsTerminal) {
    return yield* Prompt.run(Prompt.Password({ message: "Password" }));
  }
  const line = yield* stdio.stdin.pipe(Stream.decodeText(), Stream.splitLines, Stream.runHead);
  if (Option.isNone(line)) {
    return yield* new PasswordMissing();
  }
  return Redacted.make(line.value);
});

const createCommand = Command.make(
  "create",
  {
    db: dbFlag,
    email: Flag.String("email").pipe(Flag.withDescription("The email the user signs in with.")),
    name: Flag.String("name").pipe(Flag.withDescription("The user's name.")),
    currency: Flag.String("currency").pipe(
      Flag.withDescription("ISO 4217 code of the user's main currency, such as KZT."),
    ),
    country: Flag.String("country").pipe(
      Flag.withDescription("ISO 3166-1 alpha-2 code of the user's country, such as KZ."),
      Flag.optional,
    ),
  },
  ({ db, email, name, currency, country }) =>
    Effect.gen(function* () {
      const password = yield* readPassword;
      const auth = yield* Auth.Auth;
      yield* auth.createUser({
        email,
        name,
        password,
        currency: currency.toUpperCase(),
        countryCode: Option.getOrUndefined(country)?.toUpperCase(),
      });
      yield* Console.log(`Created the user ${email}.`);
    }).pipe(withAdmin(db)),
).pipe(
  Command.withDescription(
    "Sign a user up. The password comes from AQMONEY_PASSWORD, a prompt, or standard input.",
  ),
);

const passwordCommand = Command.make(
  "password",
  {
    db: dbFlag,
    email: Flag.String("email").pipe(Flag.withDescription("The email the user signs in with.")),
  },
  ({ db, email }) =>
    Effect.gen(function* () {
      const password = yield* readPassword;
      const auth = yield* Auth.Auth;
      yield* auth.setPassword(email, password);
      yield* Console.log(`Changed the password of ${email} and signed them out everywhere.`);
    }).pipe(withAdmin(db)),
).pipe(
  Command.withDescription(
    "Give a user a new password and sign them out everywhere. It is read as for `user create`.",
  ),
);

export const userCommand = Command.make("user").pipe(
  Command.withDescription("Manage users."),
  Command.withSubcommands([createCommand, passwordCommand]),
);
