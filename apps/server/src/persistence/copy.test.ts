import { DatabaseSync } from "node:sqlite";

import { assert, it } from "vite-plus/test";

import * as Copy from "./copy.ts";

const database = () => {
  const file = new DatabaseSync(":memory:");
  file.exec(`
    CREATE TABLE a_child (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES z_parent(id) ON DELETE CASCADE, sealed BLOB);
    CREATE TABLE z_parent (id TEXT PRIMARY KEY, rate REAL, note TEXT);
    CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, name TEXT);
  `);
  const run: Copy.Run = (statement, ...values) => file.prepare(statement).all(...values);
  return { file, run };
};

it("copies every row exactly, whatever order its references come in", () => {
  const from = database();
  from.file.exec(`
    INSERT INTO z_parent VALUES ('p', 0.1, NULL), ('q', 2, '1.50');
    INSERT INTO a_child VALUES ('c', 'p', x'00ff10');
    INSERT INTO __drizzle_migrations VALUES (1, 'of this file');
  `);
  const copy = Copy.read(from.run);
  assert.deepStrictEqual(Object.keys(copy), ["a_child", "z_parent"]);

  const to = database();
  to.file.exec("INSERT INTO z_parent VALUES ('old', 1, 'gone after the copy')");
  to.file.exec("BEGIN");
  Copy.write(to.run, structuredClone(copy));
  to.file.exec("COMMIT");
  assert.deepStrictEqual(Copy.read(to.run), copy);
  assert.deepStrictEqual(to.run("PRAGMA foreign_key_check"), []);
});

it("sees an account of either kind, so that no copy takes its place unasked", () => {
  const { file, run } = database();
  file.exec('CREATE TABLE "user" (id TEXT); CREATE TABLE vaults (id TEXT)');
  assert.isFalse(Copy.hasAccounts(run));
  file.exec("INSERT INTO vaults VALUES ('sealed')");
  assert.isTrue(Copy.hasAccounts(run));
  file.exec("DELETE FROM vaults; INSERT INTO \"user\" VALUES ('old')");
  assert.isTrue(Copy.hasAccounts(run));
});

it("refuses a copy of other tables or columns", () => {
  const copy = Copy.read(database().run);
  const other = { columns: ["id"], rows: [] };
  assert.throws(() => Copy.write(database().run, { ...copy, elsewhere: other }), /elsewhere/);
  assert.throws(() => Copy.write(database().run, { ...copy, z_parent: other }), /z_parent/);
});
