import { withAppDelegate } from "expo/config-plugins.js";

const START = /#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow[\s\S]*?#endif\n/;
const CLASS = "class AppDelegate: ExpoAppDelegate {";

/**
 * An app built with Xcode 27 is stopped at launch unless its window belongs to a scene. Expo 57 has the scene delegate
 * (named in app.config.ts), but its template still opens the window itself: this takes that out.
 */
export default (config) =>
  withAppDelegate(config, (mod) => {
    const source = mod.modResults.contents;
    if (source.includes("ExpoReactNativeFactoryProvider")) {
      return mod;
    }
    if (!START.test(source) || !source.includes(CLASS)) {
      throw new Error(
        "Expo's AppDelegate template changed: see whether scene-delegate.mjs is still needed",
      );
    }
    mod.modResults.contents = source
      .replace(START, "")
      .replace(CLASS, "class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {");
    return mod;
  });
