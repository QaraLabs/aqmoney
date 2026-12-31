import type { CurrencyInfo, InstrumentId } from "#/lib/money.ts";
import { shared } from "#/lib/shared.ts";
import { useAccounts } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { JoinedAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { useInstruments } from "#/shared/api/zenmoney/instruments.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useMerchants } from "#/shared/api/zenmoney/merchants.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import { useSyncStatus } from "#/shared/api/zenmoney/sync.ts";
import type { SyncError } from "#/shared/api/zenmoney/sync.ts";
import { useTags } from "#/shared/api/zenmoney/tags.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { useUsers, userName } from "#/shared/api/zenmoney/user.ts";
import type { User } from "#/shared/api/zenmoney/user.ts";

// The reference data every screen reads together: the user's main currency, the instruments (rates and symbols),
// accounts, categories and payees, with lookups by id. One hook so each region has one loading and one error state.

export interface Ledger {
  /** The signed-in user. */
  readonly user: User;
  /** Everyone who shares the account, the signed-in user first; one user for an account nobody shares. */
  readonly users: ReadonlyArray<User>;
  /** The main currency: totals are converted into it. */
  readonly currency: InstrumentId;
  readonly instruments: ReadonlyMap<InstrumentId, Instrument>;
  /** Open accounts, the ones the panel and pickers show. */
  readonly accounts: ReadonlyArray<Account>;
  /** Every account, archived too, for the names on old transactions. */
  readonly accountsById: ReadonlyMap<string, Account>;
  /** Accounts in several currencies the reader sees as one. */
  readonly joined: JoinedAccounts;
  readonly tags: ReadonlyArray<Tag>;
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly merchants: ReadonlyArray<Merchant>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
  /** Who entered a transaction, when the account is shared; undefined for an account nobody shares. */
  readonly enteredBy: (id: number) => string | undefined;
  /** Symbol and code of an instrument, for `Amount`. */
  readonly currencyOf: (instrument: InstrumentId) => CurrencyInfo;
}

export type LedgerState =
  | { readonly status: "pending"; readonly ledger?: undefined; readonly error?: undefined }
  /** Nothing published yet and the sync that would publish it failed. */
  | { readonly status: "error"; readonly ledger?: undefined; readonly error: SyncError }
  | { readonly status: "ready"; readonly ledger: Ledger; readonly error?: undefined };

const UNKNOWN_CURRENCY: CurrencyInfo = { shortTitle: "¤" };

/** One ledger for every screen, so that what one of them worked out from it is ready for the others. */
const ledgerOf = shared(
  (
    allAccounts: ReadonlyArray<Account>,
    users: ReadonlyArray<User>,
    user: User,
    instruments: ReadonlyMap<InstrumentId, Instrument>,
    tags: ReadonlyArray<Tag>,
    merchants: ReadonlyArray<Merchant>,
  ): Ledger => ({
    user,
    users,
    currency: user.currency,
    instruments,
    accounts: allAccounts.filter((a) => !a.archive),
    accountsById: new Map(allAccounts.map((a) => [a.id, a])),
    joined: joinAccounts(allAccounts),
    tags,
    tagsById: new Map(tags.map((t) => [t.id, t])),
    merchants,
    merchantsById: new Map(merchants.map((m) => [m.id, m])),
    enteredBy: (id) => {
      const by = users.length > 1 ? users.find((u) => u.id === id) : undefined;
      return by && userName(by);
    },
    currencyOf: (id) => instruments.get(id) ?? UNKNOWN_CURRENCY,
  }),
);

export function useLedger(): LedgerState {
  const users = useUsers().data;
  const user = users?.[0];
  const instruments = useInstruments().data;
  const allAccounts = useAccounts({ archived: true }).data;
  const tags = useTags().data;
  const merchants = useMerchants().data;
  const { error } = useSyncStatus();

  const ledger =
    users && user && instruments && allAccounts && tags && merchants
      ? ledgerOf(allAccounts, users, user, instruments, tags, merchants)
      : undefined;

  if (ledger) {
    return { status: "ready", ledger };
  }
  if (error) {
    return { status: "error", error };
  }
  return { status: "pending" };
}
