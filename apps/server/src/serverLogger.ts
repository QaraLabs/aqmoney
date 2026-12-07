import * as Logger from "effect/Logger";

// Readable in a terminal, one JSON object per line for a log collector.
// Logger.layer replaces the default logger, so the choice is the whole set.
export const layer = Logger.layer([
  process.stdout.isTTY ? Logger.consolePretty() : Logger.consoleJson,
]);
