// delete: one tool for everything that can be deleted, in one atomic call.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { deleteAccounts } from "./accounts.ts";
import { absent, decode, fail, Texts } from "./arguments.ts";
import { deleteCategories, deleteMerchants } from "./categories.ts";
import { deleteContext } from "./goals.ts";
import type { Call } from "./Ledger.ts";
import { deleteScheduled } from "./scheduled.ts";
import { deleteTransactions } from "./transactions.ts";

const deleteArguments = decode(
  Schema.Struct({
    transactionIds: absent(Texts),
    scheduleIds: absent(Texts),
    scheduledTransactionIds: absent(Texts),
    categoryIds: absent(Texts),
    merchantIds: absent(Texts),
    contextIds: absent(Texts),
    accountIds: absent(Texts),
  }),
);

export const deleteObjects = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* deleteArguments(args);
  const given = {
    transactionIds: input.transactionIds ?? [],
    scheduleIds: input.scheduleIds ?? [],
    scheduledTransactionIds: input.scheduledTransactionIds ?? [],
    categoryIds: input.categoryIds ?? [],
    merchantIds: input.merchantIds ?? [],
    contextIds: input.contextIds ?? [],
    accountIds: input.accountIds ?? [],
  };
  const lists = Object.values(given);
  if (lists.every((ids) => ids.length === 0) || lists.some((ids) => ids.length > 200)) {
    return yield* fail("give 1-200 ids in at least one list");
  }
  // Transactions and payments first: what follows rewrites the operations that are left.
  const transactions = yield* deleteTransactions(call, given.transactionIds);
  const { schedules, scheduledTransactions } = yield* deleteScheduled(
    call,
    given.scheduleIds,
    given.scheduledTransactionIds,
  );
  const categories = yield* deleteCategories(call, given.categoryIds);
  const merchants = yield* deleteMerchants(call, given.merchantIds);
  const context = yield* deleteContext(call, given.contextIds);
  // Accounts last: the server rewrites what is left on them.
  const accounts = yield* deleteAccounts(call, given.accountIds);
  return Object.fromEntries(
    Object.entries({
      transactions,
      schedules,
      scheduledTransactions,
      categories,
      merchants,
      context,
      accounts,
    }).filter(([, results]) => results.length > 0),
  );
});
