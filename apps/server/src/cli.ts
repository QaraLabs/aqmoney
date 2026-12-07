import { Command } from "effect/cli";

import { serveCommand } from "./cli/serve.ts";

export const cli = Command.make("aqmoney-server").pipe(
  Command.withDescription("The AqMoney server: a ZenMoney-compatible API."),
  Command.withSubcommands([serveCommand]),
);
