import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { Command } from "effect/cli";

import * as Rates from "../rates/Rates.ts";
import { dbFlag, withAdmin } from "./config.ts";

const stored = (currencies: number) =>
  Console.log(`Stored today's exchange rates of ${currencies} currencies.`);

const fetchCommand = Command.make("fetch", { db: dbFlag }, ({ db }) =>
  Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    yield* rates.refresh.pipe(
      Effect.tap(stored),
      // One source failed: the command fails with it, after saying what the other one gave.
      Effect.tapErrorTag("RatesUnavailable", (error) => stored(error.stored)),
    );
  }).pipe(withAdmin(db)),
).pipe(Command.withDescription("Fetch exchange rates once, now."));

export const ratesCommand = Command.make("rates").pipe(
  Command.withDescription("Manage exchange rates."),
  Command.withSubcommands([fetchCommand]),
);
