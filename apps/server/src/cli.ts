import { Command } from "effect/cli";

import { ratesCommand } from "./cli/rates.ts";
import { serveCommand } from "./cli/serve.ts";
import { workerCommand } from "./cli/worker.ts";

export const cli = Command.make("aqmoney-server").pipe(
  Command.withDescription(
    "The AqMoney server: it keeps accounts that only their readers can open.",
  ),
  Command.withSubcommands([serveCommand, ratesCommand, workerCommand]),
);
