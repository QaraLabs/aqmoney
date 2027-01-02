import { oauthClient } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import type { AutoSyncEnv } from "@aqmoney/core/shared/api/zenmoney/replica.ts";
import { cookieName } from "@aqmoney/core/shared/i18n/runtime.js";
import { setPlatform } from "@aqmoney/core/platform.ts";

import { onActivity } from "#/lib/activity.ts";
import { biometrics } from "#/lib/biometrics.ts";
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
    const onFocus = () => wake("focus");
    const onOnline = () => wake("online");
    const onVisible = () => wake("visible");
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  },
  after(ms, tick) {
    const timer = window.setTimeout(tick, ms);
    return () => window.clearTimeout(timer);
  },
  now: () => Date.now(),
};

if (typeof window !== "undefined") {
  // the encrypted vault of earlier versions is not migrated; connecting again rebuilds the data
  void deleteEncryptedVault();
  paintTheme();
  setPlatform({
    storage: indexedDbStorage,
    biometrics,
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
      // a page brought back by the browser's Back button
      window.addEventListener("pageshow", shown);
      return () => {
        document.removeEventListener("visibilitychange", shown);
        window.removeEventListener("pageshow", shown);
      };
    },
    onActivity,
    localePicked: () => document.cookie.includes(`${cookieName}=`),
    clearCaches,
  });
}
