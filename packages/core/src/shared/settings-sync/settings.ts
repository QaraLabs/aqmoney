// Which settings sync, in the groups the reader chooses from, and the device's side of the sync. The choice of groups
// is each device's own. The reader's server address is left out: a device needs it before it can read anything.
import {
  accountIcons,
  accountOrder,
  archivedShown,
  characterKeyShortcuts,
  collapsedGroups,
  currencyFormat,
  customShortcuts,
  hiddenGroups,
  hiddenParts,
  homePage,
  includeCreditPayments,
  labs,
  lifeEvents,
  pageBlocks,
  panelCollapsed,
  panelEverywhere,
  savingsSet,
  screenOrder,
  sidebarWidth,
  subscriptionChoices,
  syncGroupsOff,
  transactionAccount,
  transactionColumns,
  transactionsView,
} from "#/lib/device-preferences.ts";
import type { PersistedAtom } from "#/lib/device-preferences.ts";
import { changeLocale, localeAtom } from "#/lib/locale.ts";
import { changeTheme, storedTheme, themeAtom, themePreferences } from "#/lib/theme.ts";
import { platform } from "#/platform.ts";
import { privateStorage } from "#/shared/lock/private-storage.ts";
import { isLocale } from "#/shared/i18n/runtime.js";

import { syncItems } from "./sync.ts";
import type { Base, PreferencesApi, SyncItem } from "./sync.ts";

const unsubscribeOf = (subscription: { unsubscribe(): void }) => () => subscription.unsubscribe();

const stored = (key: string, preference: PersistedAtom): SyncItem => ({
  key,
  read: preference.stored,
  adopt: preference.adopt,
  watch: (changed) => unsubscribeOf(preference.atom.subscribe(changed)),
});

const theme: SyncItem = {
  key: "theme",
  fallback: JSON.stringify("system"),
  read: () => {
    const preference = storedTheme();
    return preference && JSON.stringify(preference);
  },
  adopt: (value) => {
    const preference = themePreferences.find((p) => p === value);
    if (preference) {
      changeTheme(preference);
    }
  },
  watch: (changed) => unsubscribeOf(themeAtom.subscribe(changed)),
};

const locale: SyncItem = {
  key: "locale",
  read: () => (platform.localePicked() ? JSON.stringify(localeAtom.get()) : undefined),
  adopt: (value) => {
    if (isLocale(value)) {
      changeLocale(value);
    }
  },
  watch: (changed) => unsubscribeOf(localeAtom.subscribe(changed)),
};

export const SETTING_GROUPS = ["appearance", "entry", "accounts", "layout", "labs"] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

const groups: Record<SettingGroup, ReadonlyArray<SyncItem>> = {
  appearance: [
    theme,
    locale,
    stored("currency-format", currencyFormat),
    stored("home-page", homePage),
  ],
  entry: [
    stored("transaction-account", transactionAccount),
    stored("character-key-shortcuts", characterKeyShortcuts),
    stored("custom-shortcuts", customShortcuts),
  ],
  accounts: [
    stored("hidden-groups", hiddenGroups),
    stored("savings-set", savingsSet),
    stored("collapsed-groups", collapsedGroups),
    stored("archived-shown", archivedShown),
    stored("account-icons", accountIcons),
    stored("account-order", accountOrder),
  ],
  layout: [
    stored("panel-collapsed", panelCollapsed),
    stored("sidebar-width", sidebarWidth),
    stored("panel-everywhere", panelEverywhere),
    stored("include-credit-payments", includeCreditPayments),
    stored("hidden-parts", hiddenParts),
    stored("transactions-view", transactionsView),
    stored("transaction-columns", transactionColumns),
    stored("screen-order", screenOrder),
    stored("page-blocks", pageBlocks),
    stored("labs", labs),
  ],
  labs: [
    { ...stored("events", lifeEvents), ready: lifeEvents.ready },
    { ...stored("subscriptions", subscriptionChoices), ready: subscriptionChoices.ready },
  ],
};

const chosen = () => {
  const off = syncGroupsOff.atom.get();
  return SETTING_GROUPS.filter((group) => !off.includes(group)).flatMap((group) => groups[group]);
};

const BASE_KEY = "qaramoney-sync-base";
/** A change waits this long, so dragging a column is one request. */
const SETTLE_MS = 1000;

function readBase(): Base {
  try {
    const value: unknown = JSON.parse(privateStorage.getItem(BASE_KEY) ?? "{}");
    return Object.fromEntries(
      Object.entries(value ?? {}).filter((entry): entry is [string, string] => {
        return typeof entry[1] === "string";
      }),
    );
  } catch {
    return {};
  }
}

export interface SettingsSync {
  /** Runs one round while `current()` stays true; returns true when it completed for that session. */
  run(api: PreferencesApi, current?: () => boolean): Promise<boolean>;
  /** Calls `changed`, once things settle, after a setting or the choice of groups changes. */
  watch(changed: () => void): () => void;
  /** Forgets what was agreed, so the next round takes the server's values: another account. */
  reset(): void;
}

export function deviceSettingsSync(): SettingsSync {
  // one round at a time: two would each push over what the other just adopted
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run: (api, current = () => true) => {
      const round = tail.then(async () => {
        if (!current()) {
          return false;
        }
        const next = await syncItems(api, chosen(), readBase(), current);
        if (next === null || !current()) {
          return false;
        }
        privateStorage.setItem(BASE_KEY, JSON.stringify(next));
        return true;
      });
      tail = round.catch(() => {});
      return round;
    },
    watch: (changed) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settle = () => {
        clearTimeout(timer);
        timer = setTimeout(changed, SETTLE_MS);
      };
      const stops = [
        ...SETTING_GROUPS.flatMap((group) => groups[group]).map((item) => item.watch(settle)),
        unsubscribeOf(syncGroupsOff.atom.subscribe(settle)),
      ];
      return () => {
        clearTimeout(timer);
        for (const stop of stops) {
          stop();
        }
      };
    },
    reset: () => privateStorage.removeItem(BASE_KEY),
  };
}
