import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import { AppState } from "react-native";

import { setPlatform } from "@aqmoney/core/platform.ts";
import { NATIVE_REDIRECT_URI } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";

import { phoneBiometrics } from "./biometrics.ts";
import { keychain, rows } from "./device.ts";
import { localePicked } from "./locale.ts";
import { installPrimitives, nativeCrypto } from "./primitives.ts";
import { deviceStorage } from "./storage.ts";

// The phone under the shared code (packages/core/src/platform.ts).
// Sealing primitives go in first, before anything can open storage.
installPrimitives();

// iOS says a moment late whether there is a network; until it does, there is one
let online = true;
const heard = new Set<() => void>();
const hear = ({ isConnected }: { isConnected?: boolean }) => {
  const was = online;
  online = isConnected !== false;
  if (online && !was) {
    for (const wake of heard) {
      wake();
    }
  }
};
// oxlint-disable-next-line unicorn/prefer-top-level-await -- Metro has none, and nothing waits for this
void getNetworkStateAsync().then(hear, () => {});
addNetworkStateListener(hear);

const onShown = (shown: () => void) => {
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      shown();
    }
  });
  return () => subscription.remove();
};

const onActivity = (seen: () => void) => {
  const subscription = nativeCrypto()?.addListener("activity", seen);
  return () => subscription?.remove();
};

setPlatform({
  storage: () => deviceStorage(rows, keychain),
  biometrics: phoneBiometrics,
  oauthClient: () => ({
    // the document the web app serves lists this app's redirect address too (clientMetadata)
    clientId: "https://aqmoney.app/api/oauth-client",
    redirectUri: NATIVE_REDIRECT_URI,
  }),
  // no browser stands between, so the app asks ZenMoney itself
  receiptUrl: "https://api.zenmoney.ru/parse_qr_code/",
  autoSync: {
    visible: () => AppState.currentState === "active",
    onWake(wake) {
      const onOnline = () => wake("online");
      const onVisible = () => wake("visible");
      heard.add(onOnline);
      const stop = onShown(onVisible);
      return () => {
        heard.delete(onOnline);
        stop();
      };
    },
    after(ms, tick) {
      const timer = setTimeout(tick, ms);
      return () => clearTimeout(timer);
    },
    now: () => Date.now(),
  },
  online: () => online,
  onShown,
  onActivity,
  localePicked,
});
