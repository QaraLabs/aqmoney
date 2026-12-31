// Generates and signs the ready-made iOS 27 Shortcuts templates bundled inside the iPhone app.
// Re-run on macOS whenever the AppIntent identifiers or parameters in shortcuts/PaymentsModule.swift change:
//   node apps/mobile/scripts/build-shortcuts.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const OUT_DIR = path.resolve(import.meta.dirname, "../shortcuts/templates");

/** A Shortcuts magic variable bound to a property of a trigger's output. */
const triggerProperty = (triggerId, propertyName) => ({
  WFSerializationType: "WFTextTokenString",
  Value: {
    string: "\uFFFC",
    attachmentsByRange: {
      "{0, 1}": {
        Type: "TriggerOutput",
        TriggerIdentifier: triggerId,
        Aggrandizements: [{ Type: "WFPropertyVariableAggrandizement", PropertyName: propertyName }],
      },
    },
  },
});

const baseWorkflow = (iconColor, glyph, triggers, actions) => ({
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowClientVersion: "4046.0.2.2",
  WFWorkflowIcon: {
    WFWorkflowIconStartColor: iconColor,
    WFWorkflowIconGlyphNumber: glyph,
  },
  WFWorkflowImportQuestions: [],
  WFWorkflowInputContentItemClasses: ["WFStringContentItem"],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasOutputFallback: false,
  WFWorkflowTypes: [],
  WFWorkflowTriggers: triggers,
  WFWorkflowActions: actions,
});

// Shortcuts palette values (0xRRGGBBFF): warm gold for Apple Pay and neutral slate for bank alerts,
// using the standard Shortcuts glyph so the icon reads cleanly across Share Sheet and Automation.
const GOLD_COLOR = 4_274_264_319;
const SLATE_COLOR = 2_846_468_607;
const DEFAULT_GLYPH = 61_440;

const templates = {
  AqMoneyApplePay: baseWorkflow(
    GOLD_COLOR,
    DEFAULT_GLYPH,
    [
      {
        WFTriggerIdentifier: "WFWalletTransactionTrigger",
        WFTriggerSerializedParameters: {},
        WFTriggerUUID: "6D4A1F2B-9E3C-4A81-B7D2-104E8A9C3F01",
      },
    ],
    [
      {
        WFWorkflowActionIdentifier: "app.aqmoney.RecordWalletPayment",
        WFWorkflowActionParameters: {
          AppIntentDescriptor: {
            AppIntentIdentifier: "RecordWalletPayment",
            BundleIdentifier: "app.aqmoney",
            Name: "AqMoney",
          },
          UUID: "A19C4E2F-3D5B-48E0-9A14-7B2C6D8E0F02",
          card: triggerProperty("WFWalletTransactionTrigger", "Card or Pass"),
          amount: triggerProperty("WFWalletTransactionTrigger", "Amount"),
          merchant: triggerProperty("WFWalletTransactionTrigger", "Merchant"),
        },
      },
    ],
  ),
  AqMoneyBankNotifications: baseWorkflow(
    SLATE_COLOR,
    DEFAULT_GLYPH,
    [
      {
        WFTriggerIdentifier: "WFNotificationTrigger",
        WFTriggerSerializedParameters: {
          Conditions: {
            Value: {
              WFActionParameterFilterPrefix: 1,
              WFActionParameterFilterTemplates: [],
              WFContentPredicateBoundedDate: false,
            },
            WFSerializationType: "WFContentPredicateTableTemplate",
          },
        },
        WFTriggerUUID: "7A3C1E8B-4B7F-4D8A-9C3E-2A1B4C5D6E03",
      },
    ],
    [
      {
        WFWorkflowActionIdentifier: "app.aqmoney.RecordBankPayment",
        WFWorkflowActionParameters: {
          AppIntentDescriptor: {
            AppIntentIdentifier: "RecordBankPayment",
            BundleIdentifier: "app.aqmoney",
            Name: "AqMoney",
          },
          UUID: "8B4D2F9C-5C80-4E9B-AD4F-3B2C5D6E7F04",
          app: triggerProperty("WFNotificationTrigger", "App"),
          title: triggerProperty("WFNotificationTrigger", "Title"),
          notification: triggerProperty("WFNotificationTrigger", "Body"),
        },
      },
    ],
  ),
};

mkdirSync(OUT_DIR, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "aqmoney-shortcuts-"));
try {
  for (const [name, workflow] of Object.entries(templates)) {
    const jsonFile = path.join(work, `${name}.json`);
    const unsignedFile = path.join(work, `${name}.unsigned.shortcut`);
    const signedFile = path.join(OUT_DIR, `${name}.shortcut`);
    writeFileSync(jsonFile, JSON.stringify(workflow));
    execFileSync("plutil", ["-convert", "binary1", "-o", unsignedFile, jsonFile]);
    rmSync(signedFile, { force: true });
    execFileSync("shortcuts", [
      "sign",
      "--mode",
      "anyone",
      "--input",
      unsignedFile,
      "--output",
      signedFile,
    ]);
    process.stdout.write(`Signed ${path.relative(process.cwd(), signedFile)}\n`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
