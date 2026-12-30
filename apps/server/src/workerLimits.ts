// Tests run on Node's SQLite under the limits a Durable Object puts on a statement, so a query
// the Worker would refuse fails here too.
// https://developers.cloudflare.com/durable-objects/platform/limits/#sql-storage-limits
import { syncBuiltinESMExports } from "node:module";
import sqlite from "node:sqlite";
import type { DatabaseSyncOptions } from "node:sqlite";

const limits = {
  variableNumber: 100,
  compoundSelect: 5,
  functionArg: 32,
  likePatternLength: 50,
  sqlLength: 100_000,
  column: 100,
};

sqlite.DatabaseSync = class extends sqlite.DatabaseSync {
  constructor(path: string | Buffer | URL, options?: DatabaseSyncOptions) {
    super(path, { ...options, limits });
  }
};
syncBuiltinESMExports();
