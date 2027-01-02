// Every row of a database as JSON, to move one between a SQLite file and the Worker's storage.
// Both sides are migrated to this version first, so the tables are the same.
import * as Schema from "effect/Schema";

const Blob = Schema.Struct({ base64: Schema.String });
const Table = Schema.Struct({
  columns: Schema.Array(Schema.String),
  rows: Schema.Array(Schema.Array(Schema.Union([Schema.String, Schema.Finite, Schema.Null, Blob]))),
});
export const Copy = Schema.Record(Schema.String, Table);
export type Copy = typeof Copy.Type;

type Value = string | number | null | Uint8Array;
/** What Node or a Durable Object reads from a column. */
type Stored = Value | bigint | ArrayBuffer;
/** Runs one statement and answers its rows. */
export type Run = (
  statement: string,
  ...values: ReadonlyArray<Value>
) => ReadonlyArray<Readonly<Record<string, Stored>>>;

/** The two copies do not hold the same tables and columns, or a value is of no known type. */
export class CopyMismatch extends Schema.TaggedError<CopyMismatch>()("CopyMismatch", {
  table: Schema.String,
}) {
  override get message(): string {
    return `The copy does not match this version's table ${this.table}`;
  }
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

const encode = (table: string, value: Stored | undefined) => {
  if (value === null || typeof value === "string" || typeof value === "number") {
    return value;
  }
  if (value === undefined || typeof value === "bigint") {
    throw new CopyMismatch({ table });
  }
  // Node answers a blob as a Uint8Array, a Durable Object as an ArrayBuffer.
  return { base64: Buffer.from(new Uint8Array(value)).toString("base64") };
};

/** Our tables. Cloudflare's and the record of applied migrations start with an underscore. */
const tablesOf = (run: Run) =>
  run(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_*' ORDER BY name`,
  ).map((row) => {
    const name = String(row["name"]);
    const columns = run(`SELECT name FROM pragma_table_info(?)`, name).map((column) =>
      String(column["name"]),
    );
    return { name, columns };
  });

/** Whether anyone's account is in it, which another copy must not take the place of unasked. */
export const hasAccounts = (run: Run): boolean =>
  ["user", "vaults"].some((table) => run(`SELECT 1 FROM ${quoted(table)} LIMIT 1`).length > 0);

export const read = (run: Run): Copy =>
  Object.fromEntries(
    tablesOf(run).map(({ name, columns }) => [
      name,
      {
        columns,
        rows: run(`SELECT * FROM ${quoted(name)} ORDER BY rowid`).map((row) =>
          columns.map((column) => encode(name, row[column])),
        ),
      },
    ]),
  );

/** Replaces every row with the copy's. The caller runs it in a transaction. */
export const write = (run: Run, copy: Copy): void => {
  const tables = tablesOf(run);
  const unknown = Object.keys(copy).find((name) => !tables.some((table) => table.name === name));
  if (unknown !== undefined) {
    throw new CopyMismatch({ table: unknown });
  }
  // A row may come before the one it refers to; the references are checked at the commit.
  run("PRAGMA defer_foreign_keys = ON");
  for (const { name } of tables) {
    run(`DELETE FROM ${quoted(name)}`);
  }
  for (const { name, columns } of tables) {
    const table = copy[name];
    if (table === undefined || table.columns.join() !== columns.join()) {
      throw new CopyMismatch({ table: name });
    }
    const insert = `INSERT INTO ${quoted(name)} (${columns.map(quoted).join()}) VALUES (${columns.map(() => "?").join()})`;
    for (const row of table.rows) {
      run(
        insert,
        ...row.map((value) =>
          value !== null && typeof value === "object" ? Buffer.from(value.base64, "base64") : value,
        ),
      );
    }
  }
};
