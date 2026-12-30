import { oauthClient } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import type { AutoSyncEnv } from "@aqmoney/core/shared/api/zenmoney/replica.ts";
import { cookieName } from "@aqmoney/core/shared/i18n/runtime.js";
import { setPlatform } from "@aqmoney/core/platform.ts";

import { DEMO_FLAG_KEY } from "#/lib/boot.ts";
import { clearCaches } from "#/lib/pwa.ts";
import { paintTheme } from "#/lib/theme-paint.ts";
import { deleteEncryptedVault, indexedDbStorage } from "#/shared/api/zenmoney/indexed-db.ts";

// Imported only for what it does, so package.json lists it under `sideEffects`: without that the build drops it.
// The browser under the shared code (packages/core/src/platform.ts). On the server, which renders the
// landing page only, nothing is set.

const autoSync: AutoSyncEnv = {
  visible: () => document.visibilityState === "visible",
  onWake(wake) {
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  },
  every(ms, tick) {
    const timer = window.setInterval(tick, ms);
    return () => window.clearInterval(timer);
  },
};

if (typeof window !== "undefined") {
  // the encrypted vault of earlier versions is not migrated; connecting again rebuilds the data
  void deleteEncryptedVault();
  paintTheme();
  setPlatform({
    storage: indexedDbStorage,
    oauthClient: () => oauthClient(location.origin),
    channel: typeof BroadcastChannel === "undefined" ? null : () => new BroadcastChannel("aqmoney"),
    autoSync,
    demoFlag: {
      // sessionStorage is per tab and gone with it; blocked storage means no demo to reopen
      get: () => {
        try {
          return sessionStorage.getItem(DEMO_FLAG_KEY) === "on";
        } catch {
          return false;
        }
      },
      set: (on) => {
        try {
          if (on) {
            sessionStorage.setItem(DEMO_FLAG_KEY, "on");
          } else {
            sessionStorage.removeItem(DEMO_FLAG_KEY);
          }
        } catch {
          // not remembered: a reload leaves the demo
        }
      },
    },
    online: () => navigator.onLine,
    onShown: (shown) => {
      document.addEventListener("visibilitychange", shown);
      return () => document.removeEventListener("visibilitychange", shown);
    },
    localePicked: () => document.cookie.includes(`${cookieName}=`),
    clearCaches,
  });
}
