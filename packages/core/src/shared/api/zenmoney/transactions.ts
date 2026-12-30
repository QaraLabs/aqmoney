// Transactions: list and detail reads, saves, soft deletes and restores, and the builder for a new row.
import { eq, gte, lt, useLiveQuery } from "@tanstack/react-db";
import type { Collection, InitialQueryBuilder } from "@tanstack/react-db";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fromUnits } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";

import { zenmoneyKeys } from "./keys.ts";
import { recordedOccurrenceChanges } from "./reminders.ts";
import type { Account, Merchant, ReminderMarker, Transaction } from "./schema.ts";
import { liveResult, sessionFor, toRows, useCollections, useReplica } from "./session.ts";

export type { Transaction };

export interface TransactionFilter {
  /** Inclusive 'YYYY-MM-DD'. */
  readonly from?: string;
  /** Exclusive 'YYYY-MM-DD'. */
  readonly to?: string;
  /** Soft-deleted rows are left out unless asked for. */
  readonly includeDeleted?: boolean;
}

/** The live query for `filter`, newest first: by date, then by creation time. */
export function transactionsQuery(
  q: InitialQueryBuilder,
  transactions: Collection<Transaction, string>,
  { from, to, includeDeleted = false }: TransactionFilter,
) {
  let query = q.from({ t: transactions });
  if (!includeDeleted) {
    query = query.where(({ t }) => eq(t.deleted, false));
  }
  if (from !== undefined) {
    query = query.where(({ t }) => gte(t.date, from));
  }
  if (to !== undefined) {
    query = query.where(({ t }) => lt(t.date, to));
  }
  return query.orderBy(({ t }) => t.date, "desc").orderBy(({ t }) => t.created, "desc");
}

export function useTransactions(filter: TransactionFilter = {}) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) =>
        collections ? transactionsQuery(q, collections.transaction, filter) : undefined,
    }),
  );
}

export function useTransaction(id: string | undefined) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) =>
        collections && id !== undefined
          ? q
              .from({ t: collections.transaction })
              .where(({ t }) => eq(t.id, id))
              .findOne()
          : undefined,
    }),
  );
}

/**
 * The items of a transaction's receipt (its `qrCode`), read once per code. Under `zenmoneyKeys.all`, so signing out
 * forgets them with the rest of the data.
 */
export function useReceiptDetails(code: string | null) {
  const session = sessionFor(useQueryClient());
  return useQuery({
    queryKey: [...zenmoneyKeys.all, "receipt", code ?? ""] as const,
    queryFn: () => session.receipt(code ?? ""),
    enabled: code !== null && code.trim() !== "",
    staleTime: Infinity,
    // "not found" may turn into a receipt once the operator has sent it
    gcTime: 5 * 60_000,
    // A failed call can hold the reader for ~30 s, and some receipts never load, so trying again is
    // theirs to choose: opening Split or coming back from the operator's tab does not repeat it.
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });
}

/** Saves whole rows: a new one from `buildTransaction`, or an edited copy of a row read from a hook. */
export function useSaveTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Transaction | ReadonlyArray<Transaction>) =>
      replica().save({ transaction: toRows(rows) }),
  });
}

/**
 * Saves a row and, when it names a payee for the first time, that payee's record with it, in one save: refused, both
 * are undone.
 */
export function useSaveTransactionWithPayee() {
  const replica = useReplica();
  return useMutation({
    mutationFn: ({
      transaction,
      merchant,
      planned,
    }: {
      readonly transaction: Transaction;
      readonly merchant?: Merchant;
      /** The planned operation this transaction records: tied to it, and marked processed with it. */
      readonly planned?: ReminderMarker;
    }) =>
      replica().save({
        ...(merchant && { merchant: [merchant] }),
        ...(planned
          ? recordedOccurrenceChanges(transaction, planned)
          : { transaction: [transaction] }),
      }),
  });
}

/**
 * Soft delete: ZenMoney deletes transactions with `deleted: true` and keeps the row, so it can be listed and
 * recorded again (`useRestoreTransaction`).
 */
export function useDeleteTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Transaction | ReadonlyArray<Transaction>) =>
      replica().save({
        transaction: toRows(rows).map(deletedTransaction),
      }),
  });
}

export const deletedTransaction = (t: Transaction): Transaction => ({ ...t, deleted: true });

/**
 * Undoes a delete. Deletion is final on the server: it answers a deleted row saved with `deleted: false` with the row
 * still deleted (probe 180). So each comes back as a new row with the same contents, and the deleted one stays deleted.
 */
export function useRestoreTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Transaction | ReadonlyArray<Transaction>) =>
      replica().save({
        transaction: toRows(rows).map(restoredTransaction),
      }),
  });
}

export const restoredTransaction = (t: Transaction): Transaction => ({
  ...t,
  id: crypto.randomUUID(),
  deleted: false,
});

// ---- builder ----

type AccountRef = Pick<Account, "id" | "instrument">;

interface DraftDetails {
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly payee?: string | null;
  readonly merchant?: string | null;
  readonly comment?: string | null;
  /** A fiscal receipt's QR text, as ZenMoney's apps store it. */
  readonly qrCode?: string | null;
}

export type TransactionDraft = DraftDetails &
  (
    | {
        readonly kind: "expense" | "income";
        readonly account: AccountRef;
        readonly amount: Money;
        /** The first tag is the category. */
        readonly tags?: ReadonlyArray<string>;
        /** What it cost in another currency (a $100 purchase on a tenge card); `amount` is what the account was charged. */
        readonly original?: Money | null;
      }
    | {
        readonly kind: "transfer";
        readonly from: AccountRef;
        readonly to: AccountRef;
        /** What leaves `from`, in its currency. */
        readonly outcome: Money;
        /** What arrives in `to`, in its currency. */
        readonly income: Money;
      }
    | {
        /**
         * A debt, as ZenMoney records it: a transfer between one of the user's accounts and the debt account, the
         * person named by the payee. Lent moves money out of `account` into the debt account (also paying back
         * what I owed); borrowed moves it out of the debt account into `account` (also being paid back).
         */
        readonly kind: "debt";
        readonly direction: "lent" | "borrowed";
        readonly account: AccountRef;
        readonly debt: Pick<AccountRef, "id">;
        /** In `account`'s currency; the debt-side leg is the same amount in the same currency. */
        readonly amount: Money;
      }
  );

export type DraftProblem = "amount-not-positive" | "currency-mismatch" | "same-account";

/** The draft cannot become a valid ZenMoney transaction. `problem` is for the UI to translate. */
export class InvalidDraftError extends Error {
  readonly problem: DraftProblem;
  constructor(problem: DraftProblem) {
    super(`Invalid transaction draft: ${problem}`);
    this.name = "InvalidDraftError";
    this.problem = problem;
  }
}

function amountOn(account: AccountRef, value: Money): number {
  if (value.units <= 0) {
    throw new InvalidDraftError("amount-not-positive");
  }
  // each leg is stored in its account's currency
  if (value.instrument !== account.instrument) {
    throw new InvalidDraftError("currency-mismatch");
  }
  return fromUnits(value.units);
}

/**
 * A complete new transaction row. Income and expense use one account on both legs with the other amount 0; a
 * transfer has both legs positive, each in its own account's currency. The engine stamps `changed` again on save.
 */
export function buildTransaction(
  draft: TransactionDraft,
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Transaction {
  const now = context.now ?? Math.floor(Date.now() / 1000);
  let legs: Pick<
    Transaction,
    | "incomeAccount"
    | "outcomeAccount"
    | "incomeInstrument"
    | "outcomeInstrument"
    | "income"
    | "outcome"
    | "tag"
    | "opIncome"
    | "opIncomeInstrument"
    | "opOutcome"
    | "opOutcomeInstrument"
  >;
  if (draft.kind === "debt") {
    if (draft.account.id === draft.debt.id) {
      throw new InvalidDraftError("same-account");
    }
    const value = amountOn(draft.account, draft.amount);
    // The debt account keeps each debt in the currency it was made in (the accounts panel sums a
    // person's debts per currency), so its leg carries the account's currency, not its own.
    const mine = { account: draft.account.id, instrument: draft.account.instrument };
    const debt = { account: draft.debt.id, instrument: draft.account.instrument };
    const [from, to] = draft.direction === "lent" ? [mine, debt] : [debt, mine];
    legs = {
      outcomeAccount: from.account,
      outcomeInstrument: from.instrument,
      outcome: value,
      incomeAccount: to.account,
      incomeInstrument: to.instrument,
      income: value,
      tag: null,
      opIncome: null,
      opIncomeInstrument: null,
      opOutcome: null,
      opOutcomeInstrument: null,
    };
  } else if (draft.kind === "transfer") {
    if (draft.from.id === draft.to.id) {
      throw new InvalidDraftError("same-account");
    }
    legs = {
      outcomeAccount: draft.from.id,
      outcomeInstrument: draft.from.instrument,
      outcome: amountOn(draft.from, draft.outcome),
      incomeAccount: draft.to.id,
      incomeInstrument: draft.to.instrument,
      income: amountOn(draft.to, draft.income),
      tag: null,
      opIncome: null,
      opIncomeInstrument: null,
      opOutcome: null,
      opOutcomeInstrument: null,
    };
  } else {
    const value = amountOn(draft.account, draft.amount);
    const original = draft.original;
    if (original && original.units <= 0) {
      throw new InvalidDraftError("amount-not-positive");
    }
    // the same currency as the account is no original amount at all
    const op = original && original.instrument !== draft.account.instrument ? original : null;
    legs = {
      incomeAccount: draft.account.id,
      outcomeAccount: draft.account.id,
      incomeInstrument: draft.account.instrument,
      outcomeInstrument: draft.account.instrument,
      income: draft.kind === "income" ? value : 0,
      outcome: draft.kind === "expense" ? value : 0,
      tag: draft.tags && draft.tags.length > 0 ? [...draft.tags] : null,
      opIncome: op && draft.kind === "income" ? fromUnits(op.units) : null,
      opIncomeInstrument: op && draft.kind === "income" ? op.instrument : null,
      opOutcome: op && draft.kind === "expense" ? fromUnits(op.units) : null,
      opOutcomeInstrument: op && draft.kind === "expense" ? op.instrument : null,
    };
  }
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    created: now,
    changed: now,
    deleted: false,
    hold: null,
    viewed: true,
    source: null,
    qrCode: draft.qrCode?.trim() || null,
    originalPayee: null,
    incomeBankID: null,
    outcomeBankID: null,
    mcc: null,
    reminderMarker: null,
    latitude: null,
    longitude: null,
    ...legs,
    merchant: draft.merchant ?? null,
    payee: draft.payee?.trim() || null,
    comment: draft.comment?.trim() || null,
    date: draft.date,
  };
}
