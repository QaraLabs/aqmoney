// Presence and type checks of pushed objects, with ZenMoney's messages in ZenMoney's order
// (probes 048-166, "required-*").
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Money from "../money/Money.ts";
import type { WritableKind } from "./entities.ts";
import * as Json from "../json/Json.ts";

/**
 * A request ZenMoney refuses with 400 {"error":{"code":"validationError",...}}. The message is
 * ZenMoney's text for the client and names the object; it is the answer, never a log line.
 */
export class ValidationError extends Schema.TaggedError<ValidationError>()("ValidationError", {
  message: Schema.String,
  /** The missing object a relation points at (probe 185). */
  details: Schema.optionalKey(
    Schema.Struct({
      object: Schema.String,
      objectID: Schema.String,
      relation: Schema.String,
      relationID: Schema.String,
    }),
  ),
}) {}

type FieldType = "number" | "int" | "money" | "bool" | "string" | "array" | "any";

const typeName: Record<FieldType, string> = {
  number: "Number",
  int: "Number",
  money: "Number",
  bool: "Boolean",
  string: "String",
  array: "Array",
  any: "",
};

interface Spec {
  readonly name: string;
  readonly type: FieldType;
  readonly nullable: boolean;
  /** "No value for property" when absent. */
  readonly required: boolean;
  /** Absent is reported as a wrong type, not as a missing value (account.enableCorrection, probe 086). */
  readonly typedWhenAbsent?: true;
}

const req = (name: string, type: FieldType, nullable = false): Spec => ({
  name,
  type,
  nullable,
  required: true,
});
const opt = (name: string, type: FieldType, nullable = false): Spec => ({
  name,
  type,
  nullable,
  required: false,
});

const legs: ReadonlyArray<Spec> = [
  req("incomeAccount", "string"),
  req("incomeInstrument", "int"),
  req("income", "money"),
  req("outcomeAccount", "string"),
  req("outcomeInstrument", "int"),
  req("outcome", "money"),
  req("tag", "array", true),
  req("merchant", "string", true),
  req("payee", "string", true),
  req("comment", "string", true),
];

// Which properties are required, and the order they are checked in, are recorded (probe). The
// optional ones and their types are inferred from the objects ZenMoney accepted.
const specs: Record<WritableKind, ReadonlyArray<Spec>> = {
  account: [
    req("id", "string"),
    req("user", "int"),
    req("role", "int", true),
    req("private", "bool"),
    req("changed", "int"),
    req("instrument", "int"),
    req("title", "string"),
    req("startBalance", "money"),
    req("balance", "money"),
    req("type", "string"),
    req("company", "int", true),
    req("enableSMS", "bool"),
    req("syncID", "array", true),
    req("archive", "bool"),
    req("inBalance", "bool"),
    req("creditLimit", "money", true),
    {
      name: "enableCorrection",
      type: "bool",
      nullable: false,
      required: false,
      typedWhenAbsent: true,
    },
    opt("savings", "bool", true),
    opt("balanceCorrectionType", "string"),
    opt("capitalization", "bool", true),
    opt("percent", "number", true),
    opt("startDate", "string", true),
    opt("endDateOffset", "int", true),
    opt("endDateOffsetInterval", "string", true),
    opt("payoffStep", "int", true),
    opt("payoffInterval", "string", true),
  ],
  // icon sits between showIncome and showOutcome in ZenMoney's order but is optional (probes 093-095).
  tag: [
    req("id", "string"),
    req("changed", "int"),
    req("user", "int"),
    req("title", "string"),
    req("parent", "string", true),
    req("showIncome", "bool"),
    opt("icon", "string", true),
    req("showOutcome", "bool"),
    opt("picture", "string", true),
    opt("color", "number", true),
    opt("budgetIncome", "bool"),
    opt("budgetOutcome", "bool"),
    opt("required", "bool", true),
    opt("archive", "bool"),
    opt("staticId", "string", true),
  ],
  merchant: [
    req("id", "string"),
    req("changed", "int"),
    req("user", "int"),
    req("title", "string"),
    opt("mcc", "int", true),
  ],
  transaction: [
    req("id", "string"),
    req("user", "int"),
    req("created", "int"),
    req("changed", "int"),
    ...legs,
    req("date", "string"),
    req("reminderMarker", "string", true),
    req("incomeBankID", "any", true),
    req("outcomeBankID", "any", true),
    req("opIncome", "money", true),
    req("opOutcome", "money", true),
    req("opIncomeInstrument", "int", true),
    req("opOutcomeInstrument", "int", true),
    req("latitude", "number", true),
    req("longitude", "number", true),
    req("deleted", "bool"),
    opt("originalPayee", "string", true),
    opt("hold", "bool", true),
    opt("viewed", "bool"),
    opt("qrCode", "string", true),
    opt("source", "string", true),
    opt("mcc", "int", true),
  ],
  reminder: [
    req("id", "string"),
    req("user", "int"),
    req("changed", "int"),
    ...legs,
    req("step", "int", true),
    req("interval", "string", true),
    req("startDate", "string"),
    req("endDate", "string", true),
    opt("notify", "bool"),
    opt("points", "array", true),
  ],
  reminderMarker: [
    req("id", "string"),
    req("user", "int"),
    req("changed", "int"),
    ...legs,
    req("date", "string"),
    req("reminder", "string"),
    req("state", "string"),
    opt("notify", "bool"),
    opt("isForecast", "bool"),
  ],
  budget: [
    req("changed", "int"),
    req("user", "int"),
    req("tag", "string", true),
    req("date", "string"),
    req("income", "money"),
    req("incomeLock", "bool"),
    req("outcome", "money"),
    req("outcomeLock", "bool"),
    opt("isIncomeForecast", "bool"),
    opt("isOutcomeForecast", "bool"),
  ],
  // Required user properties in recorded order (probes 284, 297, 325); the rest are optional.
  user: [
    req("id", "int"),
    req("changed", "int"),
    req("currency", "int"),
    req("parent", "int", true),
    opt("monthStartDay", "int"),
    opt("isForecastEnabled", "bool"),
    opt("planBalanceMode", "string"),
    opt("planSettings", "string"),
    opt("countryCode", "string", true),
    opt("country", "int", true),
  ],
};

const entityTitle: Record<WritableKind, string> = {
  account: "Account",
  tag: "Tag",
  merchant: "Merchant",
  transaction: "Transaction",
  reminder: "Reminder",
  reminderMarker: "ReminderMarker",
  budget: "Budget",
  user: "User",
};

/** "<Entity> <id>", as every message names an object (a budget by "<tag>#<date>", probes 159-166). */
export const objectLabel = (kind: WritableKind, object: Json.Members): string =>
  kind === "budget"
    ? `Budget ${Json.label(object["tag"])}#${Json.label(object["date"])}`
    : `${entityTitle[kind]} ${Json.label(object["id"])}`;

const uuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** A property that holds something ZenMoney does not take (probes 192, 202). */
export const wrongValue = (name: string, label: string): ValidationError =>
  new ValidationError({ message: `Invalid property "${name}" in object ${label}. Wrong value` });

const wrongType = (spec: Spec, label: string): ValidationError =>
  new ValidationError({
    message: `Invalid property "${spec.name}" in object ${label}. Wrong type. Must be ${typeName[spec.type]}`,
  });

const listOf = (value: ReadonlyArray<unknown>, isItem: (item: unknown) => boolean): boolean =>
  value.every((item) => item === null || isItem(item));

const checkType = (spec: Spec, value: unknown, label: string): ValidationError | undefined => {
  const isNumber = Json.isNum(value);
  switch (spec.type) {
    case "number":
      return isNumber ? undefined : wrongType(spec, label);
    case "int":
      if (!isNumber) {
        return wrongType(spec, label);
      }
      return Json.integer(value) === undefined ? wrongValue(spec.name, label) : undefined;
    case "money":
      if (!isNumber) {
        return wrongType(spec, label);
      }
      return Option.isNone(Money.parse(value.source)) ? wrongValue(spec.name, label) : undefined;
    case "bool":
      return typeof value === "boolean" ? undefined : wrongType(spec, label);
    case "string":
      return typeof value === "string" ? undefined : wrongType(spec, label);
    case "array": {
      if (!Array.isArray(value)) {
        return wrongType(spec, label);
      }
      if (spec.name === "tag") {
        // probe 335: null items in tag are refused.
        return value.every((item) => typeof item === "string")
          ? undefined
          : wrongValue(spec.name, label);
      }
      const isItem =
        spec.name === "points"
          ? (item: unknown) => Json.float(item) !== undefined
          : (item: unknown) => typeof item === "string";
      return listOf(value, isItem) ? undefined : wrongValue(spec.name, label);
    }
    case "any":
      return typeof value === "string" || isNumber ? undefined : wrongType(spec, label);
  }
};

/** Checks presence and JSON types in ZenMoney's order and returns the first problem. */
export const validate = (kind: WritableKind, object: Json.Members): ValidationError | undefined => {
  const label = objectLabel(kind, object);
  for (const spec of specs[kind]) {
    const value = object[spec.name];
    if (value === undefined) {
      if (spec.required) {
        return new ValidationError({
          message: `No value for property "${spec.name}" in object ${label} provided.`,
        });
      }
      if (spec.typedWhenAbsent) {
        return wrongType(spec, label);
      }
      continue;
    }
    if (value === null) {
      if (spec.nullable) {
        continue;
      }
      // probe 267
      return new ValidationError({
        message: `Invalid property "${spec.name}" in object ${label}. Value must not be null`,
      });
    }
    const problem = checkType(spec, value, label);
    if (problem !== undefined) {
      return problem;
    }
    if (spec.name === "id" && kind !== "user" && typeof value === "string" && !uuid.test(value)) {
      return wrongValue("id", label);
    }
  }
  return undefined;
};

const ymd = /^(\d{4})-(\d{2})-(\d{2})$/;
const dotted = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/;

/** Whether the text is a calendar date written YYYY-MM-DD. */
export const isCalendarDate = (date: string): boolean => {
  const match = ymd.exec(date);
  if (match === null) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return days !== undefined && day >= 1 && day <= days;
};

/**
 * The date a client's text means, as YYYY-MM-DD: that form itself, an ISO date-time (its date
 * part) and N.N.YYYY, which is read month first as a JavaScript Date reads it (ZenMoney stored
 * "05.12.2026" as 2026-05-12, probe 191). None for anything else: what ZenMoney does with other
 * forms is not recorded.
 */
export const parseDate = (text: string): Option.Option<string> => {
  const head = text.slice(0, 10);
  const rest = text.charAt(10);
  if (ymd.test(head) && (rest === "" || rest === "T" || rest === " ")) {
    return isCalendarDate(head) ? Option.some(head) : Option.none();
  }
  const match = dotted.exec(text);
  if (match === null) {
    return Option.none();
  }
  const [, month = "", day = "", year = ""] = match;
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isCalendarDate(date) ? Option.some(date) : Option.none();
};
