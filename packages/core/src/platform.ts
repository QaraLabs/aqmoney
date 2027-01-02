// What the shared code needs from the device it runs on. Each app gives its own before anything renders
// (apps/web/src/platform.ts, apps/mobile/src/platform). Until then, in tests and on the server, nothing is stored,
// nothing reports a change and the network counts as up.
import type { AutoSyncEnv } from "#/shared/api/zenmoney/replica.ts";
import type { DataStorage } from "#/shared/api/zenmoney/storage.ts";
import type { Biometrics } from "#/shared/lock/device-lock.ts";

export interface Platform {
  /**
   * Where the sign-in and the replica are kept, sealed by the app's lock. Null: nowhere, so there is no session to
   * reopen.
   */
  storage: (() => DataStorage) | null;
  /** Face ID and its kind, as a way to unlock beside the password. Null where there is none. */
  biometrics: Biometrics | null;
  /** The app as an OAuth client of an AqMoney server (shared/api/aqmoney/oauth.ts). */
  oauthClient: () => { clientId: string; redirectUri: string };
  /** Where a ZenMoney receipt is asked for. */
  receiptUrl: string;
  /** Tabs tell each other about syncs and sign-ins. Null: there is only one. */
  channel: (() => BroadcastChannel) | null;
  autoSync: AutoSyncEnv | null;
  /** "The demo is on", for as long as this tab or this run of the app lives. */
  demoFlag: { get(): boolean; set(on: boolean): void };
  /** False only when the device knows it has no network. */
  online: () => boolean;
  /** Calls `shown` when the app comes back to the front. Returns the unsubscribe. */
  onShown: (shown: () => void) => () => void;
  /** Calls `seen` whenever the reader touches the app, in any of its tabs. Returns the unsubscribe. */
  onActivity: (seen: () => void) => () => void;
  /** Whether the reader has picked a language here, rather than following the device's. */
  localePicked: () => boolean;
  /** Deletes what the app itself cached, when the reader signs out. */
  clearCaches: () => Promise<void>;
}

let demo = false;

export const platform: Platform = {
  storage: null,
  biometrics: null,
  oauthClient: () => {
    throw new Error("No OAuth client on this platform");
  },
  receiptUrl: "/api/receipt",
  channel: null,
  autoSync: null,
  demoFlag: {
    get: () => demo,
    set: (on) => {
      demo = on;
    },
  },
  online: () => true,
  onShown: () => () => {},
  onActivity: () => () => {},
  localePicked: () => false,
  clearCaches: async () => {},
};

export function setPlatform(device: Partial<Platform>): void {
  Object.assign(platform, device);
}
