import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { IOSConfig, withXcodeProject } from "expo/config-plugins.js";

const CATALOG = path.join(import.meta.dirname, "../../../packages/core/messages");

const FACE_ID_REASON = {
  en: "Unlock AqMoney with Face ID.",
  ru: "Открывать AqMoney с помощью Face ID.",
  kk: "AqMoney қолданбасын Face ID арқылы ашу.",
};

const CAMERA_REASON = {
  en: "Scan an AqMoney account key QR code.",
  ru: "Сканировать QR-код ключа аккаунта AqMoney.",
  kk: "AqMoney аккаунт кілтінің QR кодын сканерлеу.",
};

function writeCatalog(project, projectName, platformProjectRoot, name, strings) {
  const filepath = `${projectName}/${name}`;
  writeFileSync(
    path.join(platformProjectRoot, filepath),
    JSON.stringify({ sourceLanguage: "en", strings, version: "1.0" }),
  );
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
}

/**
 * Shortcuts shows the actions before the app runs, and iOS shows the Face ID permission prompt from InfoPlist, so both
 * go into the Xcode project as string catalogs in all three languages.
 */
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
    const infoPlistStrings = {
      NSFaceIDUsageDescription: {
        extractionState: "manual",
        localizations: Object.fromEntries(
          Object.entries(FACE_ID_REASON).map(([locale, value]) => [
            locale,
            { stringUnit: { state: "translated", value } },
          ]),
        ),
      },
      NSCameraUsageDescription: {
        extractionState: "manual",
        localizations: Object.fromEntries(
          Object.entries(CAMERA_REASON).map(([locale, value]) => [
            locale,
            { stringUnit: { state: "translated", value } },
          ]),
        ),
      },
    };
    const project = mod.modResults;
    writeCatalog(project, projectName, platformProjectRoot, "Localizable.xcstrings", strings);
    writeCatalog(
      project,
      projectName,
      platformProjectRoot,
      "InfoPlist.xcstrings",
      infoPlistStrings,
    );
    return mod;
  });
