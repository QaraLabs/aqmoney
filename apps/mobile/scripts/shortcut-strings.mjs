import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { IOSConfig, withXcodeProject } from "expo/config-plugins.js";

const CATALOG = path.join(import.meta.dirname, "../../../packages/core/messages");

/** Shortcuts shows the actions before the app runs, so their names go from the message catalog into the Xcode project. */
export default (config) =>
  withXcodeProject(config, (mod) => {
    const { projectName, platformProjectRoot } = mod.modRequest;
    const strings = {};
    for (const locale of ["en", "ru", "kk"]) {
      const messages = JSON.parse(readFileSync(path.join(CATALOG, `${locale}.json`), "utf8"));
      for (const [key, value] of Object.entries(messages)) {
        if (key.startsWith("intent_")) {
          strings[key] ??= { extractionState: "manual", localizations: {} };
          strings[key].localizations[locale] = { stringUnit: { state: "translated", value } };
        }
      }
    }
    const filepath = `${projectName}/Localizable.xcstrings`;
    writeFileSync(
      path.join(platformProjectRoot, filepath),
      JSON.stringify({ sourceLanguage: "en", strings, version: "1.0" }),
    );
    const project = mod.modResults;
    if (!project.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath,
        groupName: projectName,
        project,
        isBuildFile: true,
      });
    }
    // the `xcode` package does not know string catalogs and would leave the file's type out
    for (const file of Object.values(project.pbxFileReferenceSection())) {
      if (file.path === filepath || file.path === `"${filepath}"`) {
        delete file.explicitFileType;
        delete file.fileEncoding;
        file.lastKnownFileType = "text.json.xcstrings";
      }
    }
    return mod;
  });
