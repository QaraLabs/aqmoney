// What one user of a shared space may see and change (docs/internals/shared-access.md). Every
// reader and writer of a space's documents for a user goes through these rules.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";

/** Something only the main user of a space may do, asked by a member. */
export class MainUserOnly extends Schema.TaggedError<MainUserOnly>()("MainUserOnly", {}) {
  override get message(): string {
    return "Only the main user may do this";
  }
}

/** Who acts on a space: `user` is the caller's ZenMoney user, `space` the main user's id. */
export interface Caller {
  readonly user: number;
  readonly space: number;
}

/** The main user is the one whose id is the space. */
export const isMain = (caller: Caller): boolean => caller.user === caller.space;

/** The space, for what only the main user may do; a member is refused. */
export const mainSpace = (caller: Caller) =>
  isMain(caller) ? Effect.succeed(caller.space) : Effect.fail(new MainUserOnly());

/**
 * The accounts personal to someone other than `viewer`: `role` names a current user of the space.
 * A `role` naming nobody here (one copied from ZenMoney, say) leaves the account general.
 */
export const hiddenAccounts = (
  viewer: number,
  users: ReadonlySet<number>,
  accounts: Iterable<{ readonly id: string; readonly role: number | null }>,
): Set<string> => {
  const hidden = new Set<string>();
  for (const { id, role } of accounts) {
    if (role !== null && role !== viewer && users.has(role)) {
      hidden.add(id);
    }
  }
  return hidden;
};

interface Sides {
  readonly incomeAccount: unknown;
  readonly outcomeAccount: unknown;
}

/**
 * How much of an object with money sides lies on hidden accounts: none of it ("open"), one side
 * ("partial", a transfer or a debt), or every side it has ("closed").
 */
export const exposure = (
  hidden: ReadonlySet<string>,
  object: Sides,
): "open" | "partial" | "closed" => {
  const sides = [object.incomeAccount, object.outcomeAccount].filter(
    (side): side is string => typeof side === "string",
  );
  const count = sides.filter((side) => hidden.has(side)).length;
  return count === 0 ? "open" : count === sides.length ? "closed" : "partial";
};

/** What another user's personal account is reduced to: its name, kind and currency. */
const stub = (account: Json.Members): Json.Members => ({
  ...account,
  startBalance: 0,
  balance: 0,
  company: null,
  enableSMS: false,
  syncID: null,
  inBalance: false,
  creditLimit: 0,
});

/** A transaction with a hidden side keeps its amounts and accounts, and nothing that describes it. */
const blanked = (transaction: Json.Members): Json.Members => {
  const { mcc: _mcc, ...rest } = transaction;
  return {
    ...rest,
    originalPayee: null,
    qrCode: null,
    comment: null,
    payee: null,
    latitude: null,
    longitude: null,
    merchant: null,
    incomeBankID: null,
    outcomeBankID: null,
    reminderMarker: null,
    tag: null,
  };
};

/**
 * A stored document as the viewer may see it: as stored, reduced, or undefined when it is not
 * theirs to see at all. `data` is the document's JSON text.
 */
export const view = (
  hidden: ReadonlySet<string>,
  kind: string,
  data: string,
): string | undefined => {
  if (hidden.size === 0) {
    return data;
  }
  if (
    kind !== "account" &&
    kind !== "transaction" &&
    kind !== "reminder" &&
    kind !== "reminderMarker"
  ) {
    return data;
  }
  const document = Json.parse(data);
  if (!Json.isMembers(document)) {
    return data;
  }
  if (kind === "account") {
    return hidden.has(Json.label(document["id"])) ? Json.stringify(stub(document)) : data;
  }
  const seen = exposure(hidden, {
    incomeAccount: document["incomeAccount"],
    outcomeAccount: document["outcomeAccount"],
  });
  if (seen === "open") {
    return data;
  }
  if (seen === "partial" && kind === "transaction") {
    return Json.stringify(blanked(document));
  }
  return undefined;
};
