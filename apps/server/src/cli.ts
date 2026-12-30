import { Command } from "effect/cli";

import { clientCommand } from "./cli/client.ts";
import { ratesCommand } from "./cli/rates.ts";
import { serveCommand } from "./cli/serve.ts";
import { tokenCommand } from "./cli/token.ts";
import { userCommand } from "./cli/user.ts";
import { workerCommand } from "./cli/worker.ts";

export const cli = Command.make("aqmoney-server").pipe(
  Command.withDescription("The AqMoney server: a ZenMoney-compatible API."),
  Command.withSubcommands([
    serveCommand,
    userCommand,
    tokenCommand,
    clientCommand,
    ratesCommand,
    workerCommand,
  ]),
);
