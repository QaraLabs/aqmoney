import type { ExpoConfig } from "expo/config";

// released with the web app and the server, under one number
import { version } from "../web/package.json";

// The scheme is the app's own OAuth redirect address: NATIVE_REDIRECT_URI in
// packages/core/src/shared/api/aqmoney/oauth.ts.
const config: ExpoConfig = {
  name: "AqMoney",
  slug: "aqmoney",
  version,
  scheme: "app.aqmoney",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  platforms: ["ios"],
  ios: {
    bundleIdentifier: "app.aqmoney",
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ["en", "ru", "kk"],
      // A self-hosted server on the reader's own network may have no certificate.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
      // scripts/scene-delegate.mjs
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [
            {
              UISceneConfigurationName: "Default Configuration",
              UISceneDelegateClassName: "EXExpoAppSceneDelegate",
            },
          ],
        },
      },
    },
  },
  plugins: [
    "expo-router",
    "./scripts/scene-delegate.mjs",
    "./scripts/shortcut-strings.mjs",
    "expo-localization",
    // SQLCipher encrypts the copy of the data; its key is in the Keychain (src/platform/storage.ts).
    ["expo-sqlite", { useSQLCipher: true }],
    ["expo-secure-store", { faceIDPermission: "Unlock AqMoney with Face ID." }],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash.png",
        imageWidth: 88,
        backgroundColor: "#f2f2f7",
        dark: { image: "./assets/splash-dark.png", backgroundColor: "#000000" },
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
    reactCompiler: false,
    inlineModules: { watchedDirectories: ["shortcuts", "native"] },
  },
};

export default config;
