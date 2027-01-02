import type { Hotkey } from "@tanstack/hotkeys";
import { createAtom } from "@tanstack/react-store";
import { z } from "zod/mini";

import { HOME_PAGES, SIDEBAR_WIDTH } from "#/lib/layout.ts";
import type { BlockPage, Lab } from "#/lib/layout.ts";
import { CURRENCY_FORMATS } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import type { AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { privateStorage } from "#/shared/lock/private-storage.ts";

// Choices that belong to the app, not to the ZenMoney account: kept in localStorage, read once at start, published as
// atoms React subscribes to, and, for a reader who connects an AqMoney server, synced between devices. Storage can be blocked (private modes, site settings); the choice then
// lasts for this visit only.

// From before the rename to AqMoney; kept so saved preferences survive it.
const PREFIX = "qaramoney-";

/** A choice as the settings sync sees it (shared/settings-sync), whatever its type. */
export interface PersistedAtom {
  readonly atom: { subscribe(listener: () => void): { unsubscribe(): void } };
  /** The value stored on this device, as JSON; undefined when it was never chosen. */
  readonly stored: () => string | undefined;
  /** Takes a value from elsewhere, if it fits. */
  readonly adopt: (value: unknown) => void;
}

function persistedAtom<T>(key: string, schema: z.ZodMiniType<T>, fallback: T) {
  const read = (): T => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        const parsed = raw === null ? null : schema.safeParse(JSON.parse(raw));
        if (parsed?.success) {
          return parsed.data;
        }
      } catch {
        // unreadable or blocked: keep the fallback
      }
    }
    return fallback;
  };
  const atom = createAtom<T>(read());
  let demo = false;
  /** In the demo nothing is chosen at first, and what is chosen there is not kept; after it the reader's own is back. */
  const inDemo = (on: boolean) => {
    if (on !== demo) {
      demo = on;
      atom.set(on ? fallback : read());
    }
  };
  const set = (value: T) => {
    atom.set(value);
    if (demo) {
      return;
    }
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // not remembered, but applied for this visit
    }
  };
  const stored = () => {
    try {
      return localStorage.getItem(PREFIX + key) === null ? undefined : JSON.stringify(atom.get());
    } catch {
      return undefined;
    }
  };
  const adopt = (value: unknown) => {
    const parsed = schema.safeParse(value);
    if (parsed.success) {
      set(parsed.data);
    }
  };
  return { atom, set, stored, adopt, inDemo };
}

// Once only savings could be hidden, under "hide-savings": carry that choice into "hidden-groups" before it is read.
if (typeof window !== "undefined") {
  try {
    const legacy = localStorage.getItem(PREFIX + "hide-savings");
    if (legacy !== null) {
      if (localStorage.getItem(PREFIX + "hidden-groups") === null) {
        localStorage.setItem(PREFIX + "hidden-groups", legacy === "true" ? '["savings"]' : "[]");
      }
      localStorage.removeItem(PREFIX + "hide-savings");
    }
  } catch {
    // blocked: nothing stored to carry over
  }
}

/**
 * Account groups whose balances are drawn as dots (DESIGN.md, Hiding balances): in the accounts panel, its strip
 * and wherever an account's balance is stated. Savings hides its figures everywhere in the app.
 */
export const hiddenGroups = persistedAtom("hidden-groups", z.array(z.string()), []);

export function setGroupHidden(group: AccountGroup, hidden: boolean) {
  const rest = hiddenGroups.atom.get().filter((g) => g !== group);
  hiddenGroups.set(hidden ? [...rest, group] : rest);
}

/**
 * The accounts the Net worth screen counts, by id; null for the default set (`savingsAccountIds`:
 * accounts marked as savings and unreserved deposits), so a new savings account joins without a visit here.
 */
export const savingsSet = persistedAtom("savings-set", z.nullable(z.array(z.string())), null);

/** The alternate app name stays on this device, outside settings sync. */
export const qaraAqsha = persistedAtom("qara-aqsha", z.boolean(), false);

/** The accounts panel folded away on wide screens. */
export const panelCollapsed = persistedAtom("panel-collapsed", z.boolean(), false);

/** The open sidebar's width in px, dragged by its edge. `boot.ts` reads it for the first paint. */
export const sidebarWidth = persistedAtom(
  "sidebar-width",
  z.int().check(z.minimum(SIDEBAR_WIDTH.min), z.maximum(SIDEBAR_WIDTH.max)),
  SIDEBAR_WIDTH.initial,
);

/** Account groups whose rows are folded in the panel: all but the everyday ones until opened. */
export const collapsedGroups = persistedAtom("collapsed-groups", z.array(z.string()), [
  "savings",
  "debts",
  "loans",
  "reserves",
]);

/** Account groups whose archived accounts are shown in the panel ("More accounts"). */
export const archivedShown = persistedAtom("archived-shown", z.array(z.string()), []);

export const accountSymbolNames = [
  "cash",
  "ccard",
  "checking",
  "deposit",
  "loan",
  "emoney",
  "star",
  "house",
] as const;

const accountIconSchema = z.union([z.literal("auto"), z.enum(accountSymbolNames), z.int()]);
export type AccountIcon = z.infer<typeof accountIconSchema>;

/** Presentation choices, keyed by account id. A bank logo does not change the bank connection. */
export const accountIcons = persistedAtom(
  "account-icons",
  z.record(z.uuid(), accountIconSchema),
  {},
);

/** The accounts by id, in the order the reader dragged them into on a phone; empty for by title. */
export const accountOrder = persistedAtom("account-order", z.array(z.string()), []);

/** Single-key shortcuts (N, /, J, K, X, [ and ]) on or off, so they can be turned off (WCAG 2.1.4). */
export const characterKeyShortcuts = persistedAtom("character-key-shortcuts", z.boolean(), true);

/** Shortcuts the reader reassigned (Settings, Keyboard), by id; null for unassigned. */
export const customShortcuts = persistedAtom(
  "custom-shortcuts",
  // the library ignores a value that is not a hotkey and an id it does not know
  z.record(z.string(), z.nullable(z.custom<Hotkey>((value) => typeof value === "string"))),
  {},
);

/**
 * The screen the app opens on (Settings, Home page): where the landing page, connecting, the demo
 * and the rail's mark send the reader. Stored as `qaramoney-home-page`, which the landing page's
 * redirect in `boot.ts` reads before the app loads.
 */
export const homePage = persistedAtom("home-page", z.enum(HOME_PAGES), HOME_PAGES[0]);

/** The screens' order in the rail and the digit shortcuts; empty for the default. */
export const screenOrder = persistedAtom("screen-order", z.array(z.string()), []);

/** What is turned on in Settings, Labs; all of it is off at first. */
export const labs = persistedAtom("labs", z.array(z.string()), []);

export function setLab(lab: Lab, on: boolean) {
  const rest = labs.atom.get().filter((l) => l !== lab);
  labs.set(on ? [...rest, lab] : rest);
}

/** Each page's blocks: their order, and those turned off (`lib/layout.ts`). */
export const pageBlocks = persistedAtom(
  "page-blocks",
  z.record(z.string(), z.object({ order: z.array(z.string()), hidden: z.array(z.string()) })),
  {},
);

/** Back to the default: an entry of its own, so the reset syncs like any other change. */
export function resetPageBlocks(page: BlockPage) {
  pageBlocks.set({ ...pageBlocks.atom.get(), [page]: { order: [], hidden: [] } });
}

/** The areas whose parts turn off one by one (`components/layout-parts.ts`). */
export type PartsArea = "figures" | "sidebar" | "panel";

/** What the reader turned off in each area, by part. */
export const hiddenParts = persistedAtom(
  "hidden-parts",
  z.record(z.string(), z.array(z.string())),
  {},
);

/** The accounts panel stays beside every page; off, beside Overview and Transactions only. */
export const panelEverywhere = persistedAtom("panel-everywhere", z.boolean(), true);

/** Show repayments alongside expenses in Overview and Breakdown. */
export const includeCreditPayments = persistedAtom("include-credit-payments", z.boolean(), false);

/** How amounts are written (Settings, Currency format): automatic by language, or a fixed format. */
export const currencyFormat = persistedAtom("currency-format", z.enum(CURRENCY_FORMATS), "auto");

/** The reader's own AqMoney server, as last used to sign in, so it is typed once; "" for none. */
export const ownServer = persistedAtom("own-server", z.string(), "");

/** Minutes without a touch after which the app locks (shared/lock). Each device's own: it is not synced. */
export const LOCK_AFTER = [1, 5, 15, 60] as const;
export const lockAfter = persistedAtom("lock-after", z.literal(LOCK_AFTER), 5);

/** The groups of settings this device does not sync (shared/settings-sync). */
export const syncGroupsOff = persistedAtom("sync-groups-off", z.array(z.string()), []);

/** Account selected for a new transaction when the screen has no account filter. */
export const transactionAccount = persistedAtom("transaction-account", z.string(), "");

/**
 * Which Transactions screen this device shows. The advanced
 * view is a full-width table with the new-transaction form always beside it, for entering many
 * transactions in a row; it needs a wide screen and falls back to the standard list below one.
 */
export const transactionsView = persistedAtom(
  "transactions-view",
  z.enum(["standard", "advanced"]),
  "standard",
);

/** The advanced view's columns: their order, widths in px, and those turned off. */
export const transactionColumns = persistedAtom(
  "transaction-columns",
  z.object({
    order: z.array(z.string()),
    sizes: z.record(z.string(), z.number()),
    hidden: z.array(z.string()),
  }),
  { order: [], sizes: {}, hidden: [] },
);

/**
 * Accounts and categories once left out of the reports on this device. Nothing reads them as a
 * filter any more: `SavedExclusions` offers them as filters in the URL once, then empties this.
 */
export const analyticsExclusions = persistedAtom(
  "analytics-exclusions",
  z.object({
    accounts: z.array(z.string()),
    categories: z.array(z.string()),
  }),
  { accounts: [], categories: [] },
);

/**
 * Choices that name accounts. The demo has accounts of its own, so the reader's would mean nothing there, and the demo's
 * nothing after it.
 */
export function openChoices(demo: boolean) {
  for (const choice of [savingsSet, accountOrder, transactionAccount]) {
    choice.inDemo(demo);
  }
}

// What the reader tries and marks on the experimental screens, for one account, sealed with its data. References to the ledger are IDs, never
// copies of rows. A demo can run next to a signed-in tab: never load the reader's data into the demo or save demo edits
// over them. A different account may also connect without a prior sign-out.
function accountAtom<T>(key: string, items: z.ZodMiniType<T>, empty: T) {
  const schema = z.object({ owner: z.string(), items });
  const atom = createAtom<T>(empty);
  let owner: string | undefined;
  /** What is kept here for the open account; undefined when nothing ever was. An emptied list is kept as empty. */
  function kept(): T | undefined {
    try {
      const raw: unknown = JSON.parse(privateStorage.getItem(PREFIX + key) ?? "null");
      const value = schema.safeParse(raw);
      if (value.success) {
        return value.data.owner === owner ? value.data.items : undefined;
      }
      // Projections was once kept without an owner: it is of the account that opens.
      const unowned = items.safeParse(raw);
      return unowned.success ? unowned.data : undefined;
    } catch {
      return undefined;
    }
  }
  /** Another tab may have written it. Publishes only a change, or two tabs would answer each other forever. */
  function reload() {
    const next = (owner === undefined ? undefined : kept()) ?? empty;
    if (JSON.stringify(next) !== JSON.stringify(atom.get())) {
      atom.set(next);
    }
  }
  function open(account: string | undefined) {
    owner = account;
    reload();
  }
  function set(next: T) {
    if (owner !== undefined) {
      privateStorage.setItem(PREFIX + key, JSON.stringify({ owner, items: next }));
    }
    atom.set(next);
  }
  function forget(demo: boolean) {
    // closed first, so the settings sync does not take this for the reader emptying it
    open(undefined);
    // leaving the demo leaves the reader's own alone
    if (!demo) {
      privateStorage.removeItem(PREFIX + key);
    }
  }
  const stored = () => {
    const value = kept();
    return value && JSON.stringify(value);
  };
  /** An account is open, and what it keeps fits the record, which the server would refuse with every setting in it. */
  const ready = () => owner !== undefined && (stored()?.length ?? 0) <= SYNCED_VALUE_MAX;
  const adopt = (value: unknown) => {
    const parsed = items.safeParse(value);
    if (parsed.success) {
      set(parsed.data);
    }
  };
  return { atom, open, set, forget, reload, stored, ready, adopt };
}

/** The longest value that is synced, some 400 transactions picked by hand: all of them share one record of a login. */
const SYNCED_VALUE_MAX = 16_384;

const amountSchema = z.object({ units: z.int(), instrument: z.int() });

/**
 * What the reader tries on Projections (DESIGN.md, Projections): the events typed in; and on the
 * phone, what a month of living without income would cost, null for the median. They say how someone's life may go, so
 * they stay out of the URL and of settings sync, and signing out forgets them.
 */
export const projection = accountAtom(
  "projection",
  z.object({
    // not in what was stored before it
    living: z._default(z.nullable(amountSchema), null),
    plans: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        amount: amountSchema,
        month: monthSchema,
        repeat: z.enum(["once", "month"]),
        on: z.boolean(),
      }),
    ),
  }),
  { living: null, plans: [] },
);

const eventSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  participants: z.array(z.string()),
  budget: z.nullable(amountSchema),
  transactions: z.array(z.string()),
  // A trip takes in what is bought on its days, but for the purchases left out by hand.
  days: z.optional(z.object({ from: z.iso.date(), to: z.iso.date() })),
  excluded: z.optional(z.array(z.string())),
});
export type LifeEvent = z.infer<typeof eventSchema>;
export const lifeEvents = accountAtom("events", z.array(eventSchema), []);

const subscriptionSchema = z.object({
  payee: z.string(),
  status: z.enum(["cancelled", "ignored", "active"]),
  date: z.iso.date(),
  // Distinguish charges added later on the cancellation day.
  known: z.array(z.string()),
});
export type SubscriptionChoice = z.infer<typeof subscriptionSchema>;
export const subscriptionChoices = accountAtom("subscriptions", z.array(subscriptionSchema), []);

const labData = [projection, lifeEvents, subscriptionChoices];

export function openLabData(user: number | undefined, server: string | undefined) {
  const owner = user === undefined ? undefined : JSON.stringify([server, user]);
  for (const lab of labData) {
    lab.open(owner);
  }
}

/** Reads what another tab saved. */
export function reloadLabData() {
  for (const lab of labData) {
    lab.reload();
  }
}

/** At a sign-out, or (`demo`) at the end of a demo. */
export function forgetLabData(demo = false) {
  for (const lab of labData) {
    lab.forget(demo);
  }
}
