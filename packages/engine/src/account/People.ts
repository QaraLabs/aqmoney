// The people who share an account, as its documents know them (docs/internals/shared-access.md). Who may sign in is the
// server's and the keys' matter (vault/api.ts); a person is a `user` document, which stays once they have left: what
// they entered names them.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";

export interface Person {
  readonly id: number;
  /** As the owner wrote it in the invitation; null for the owner of a new account, who has none. */
  readonly name: string | null;
  readonly owner: boolean;
}

/** What becomes of a person's own accounts: shared by all, the owner's, or archived. */
export type Disposal = "general" | "main" | "archive";

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

const users = Effect.fnUntraced(function* (space: number) {
  const documents = yield* Documents.Documents;
  return (yield* documents.ofKinds(space, ["user"])).map(({ row }) => row);
});

export const list = Effect.fn("People.list")(function* (space: number) {
  const people = (yield* users(space)).flatMap((row): Array<Person> =>
    row["removed"] === true || typeof row["id"] !== "number"
      ? []
      : [
          {
            id: row["id"],
            name: text(row["login"]) ?? text(row["email"]),
            owner: row["parent"] === null,
          },
        ],
  );
  return people.toSorted((a, b) => Number(b.owner) - Number(a.owner) || a.id - b.id);
});

/** Adds a person to the account, with its owner's settings to start with; their number. */
export const add = Effect.fn("People.add")(function* (space: number, name: string) {
  const documents = yield* Documents.Documents;
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  return yield* documents.transaction(
    Effect.gen(function* () {
      const all = yield* users(space);
      const owner = all.find((row) => row["id"] === space);
      if (owner === undefined) {
        return yield* Effect.die(new Error("The account has no owner"));
      }
      // never a number that was used: what someone who left had entered is not this one's
      const id = Math.max(...all.map((row) => Number(row["id"]))) + 1;
      yield* documents.put(space, "user", String(id), now, {
        ...owner,
        id,
        parent: space,
        login: name,
        email: null,
        changed: now,
      });
      return id;
    }),
  );
});

const markRemoved = Effect.fnUntraced(function* (space: number, id: number, now: number) {
  const documents = yield* Documents.Documents;
  const row = yield* documents.get(space, "user", String(id));
  if (row !== undefined) {
    const changed = { ...row, removed: true, changed: now };
    yield* documents.put(space, "user", String(id), now, changed);
  }
});

/** A person leaves, and their own accounts go where `accounts` says. */
export const remove = Effect.fn("People.remove")(function* (
  space: number,
  id: number,
  accounts: Disposal,
) {
  const documents = yield* Documents.Documents;
  const sync = yield* Sync.Sync;
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  yield* documents.transaction(
    Effect.gen(function* () {
      const own = (yield* documents.ofKinds(space, ["account"])).filter(
        ({ row }) => row["role"] === id,
      );
      if (own.length > 0) {
        // through the rules: what is on the accounts is stamped again, so everyone reads it anew
        yield* sync.push(space, {
          account: own.map(({ row }) => ({
            ...row,
            role: accounts === "main" ? space : null,
            archive: accounts === "archive" ? true : row["archive"],
          })),
        });
      }
      yield* markRemoved(space, id, now);
    }),
  );
});

/** The signed-in person leaves. Their own accounts are everyone's then, as those of nobody here. */
export const leave = Effect.fn("People.leave")(function* (id: number) {
  const documents = yield* Documents.Documents;
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  yield* documents.transaction(markRemoved(id, id, now));
});
