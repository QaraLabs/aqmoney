// The entities of the diff protocol. The field order of every struct is the order ZenMoney writes
// its properties in (the recordings in testdata/probes), so an encoded object matches byte for
// byte where the values do.
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import * as Json from "../json/Json.ts";

const { Amount, Float, Int } = Json;
const Text = Schema.String;
const Flag = Schema.Boolean;
const nullable = Schema.NullOr;

export const Instrument = Schema.Struct({
  id: Int,
  title: Text,
  shortTitle: Text,
  symbol: Text,
  rate: Float,
  changed: Int,
});
export type Instrument = typeof Instrument.Type;

export const Country = Schema.Struct({
  id: Int,
  title: Text,
  currency: Int,
  domain: nullable(Text),
});
export type Country = typeof Country.Type;

export const User = Schema.Struct({
  id: Int,
  country: nullable(Int),
  login: nullable(Text),
  parent: nullable(Int),
  countryCode: nullable(Text),
  email: nullable(Text),
  changed: Int,
  currency: Int,
  paidTill: Int,
  monthStartDay: Int,
  isForecastEnabled: Flag,
  planBalanceMode: Text,
  planSettings: Text,
  subscription: nullable(Text),
  subscriptionRenewalDate: nullable(Int),
});
export type User = typeof User.Type;

export const Account = Schema.Struct({
  id: Text,
  user: Int,
  role: nullable(Int),
  private: Flag,
  changed: Int,
  instrument: Int,
  title: Text,
  startBalance: Amount,
  balance: Amount,
  type: Text,
  company: nullable(Int),
  enableCorrection: Flag,
  enableSMS: Flag,
  syncID: nullable(Json.Strings),
  archive: Flag,
  inBalance: Flag,
  creditLimit: nullable(Amount),
  capitalization: nullable(Flag),
  percent: nullable(Float),
  startDate: nullable(Text),
  endDateOffset: nullable(Int),
  endDateOffsetInterval: nullable(Text),
  payoffStep: nullable(Int),
  payoffInterval: nullable(Text),
  savings: nullable(Flag),
  balanceCorrectionType: Text,
});
export type Account = typeof Account.Type;

export const Tag = Schema.Struct({
  id: Text,
  user: Int,
  changed: Int,
  title: Text,
  parent: nullable(Text),
  showIncome: Flag,
  showOutcome: Flag,
  archive: Flag,
  budgetIncome: Flag,
  budgetOutcome: Flag,
  required: nullable(Flag),
  icon: nullable(Text),
  color: nullable(Float),
  picture: nullable(Text),
  staticId: nullable(Text),
});
export type Tag = typeof Tag.Type;

export const Merchant = Schema.Struct({
  id: Text,
  user: Int,
  title: Text,
  changed: Int,
  mcc: nullable(Int),
});
export type Merchant = typeof Merchant.Type;

export const Budget = Schema.Struct({
  user: Int,
  changed: Int,
  date: Text,
  tag: nullable(Text),
  income: Amount,
  outcome: Amount,
  incomeLock: Flag,
  outcomeLock: Flag,
  isIncomeForecast: Flag,
  isOutcomeForecast: Flag,
});
export type Budget = typeof Budget.Type;

/** The budget's identity: "<tag>#<date>", with "null" for no tag. */
export const budgetKey = (budget: Budget): string => `${budget.tag ?? "null"}#${budget.date}`;

/** The money sides shared by reminders, markers and transactions. */
const legs = {
  income: Amount,
  outcome: Amount,
  incomeAccount: nullable(Text),
  outcomeAccount: nullable(Text),
  incomeInstrument: Int,
  outcomeInstrument: Int,
  tag: nullable(Json.Strings),
  merchant: nullable(Text),
  payee: nullable(Text),
  comment: nullable(Text),
};

export const Reminder = Schema.Struct({
  id: Text,
  user: Int,
  changed: Int,
  ...legs,
  notify: Flag,
  startDate: Text,
  endDate: nullable(Text),
  interval: nullable(Text),
  step: nullable(Int),
  points: nullable(Json.Floats),
});
export type Reminder = typeof Reminder.Type;

export const ReminderMarker = Schema.Struct({
  id: Text,
  user: Int,
  changed: Int,
  ...legs,
  notify: Flag,
  reminder: Text,
  date: Text,
  state: Text,
  isForecast: Flag,
});
export type ReminderMarker = typeof ReminderMarker.Type;

export const Transaction = Schema.Struct({
  id: Text,
  user: Int,
  date: Text,
  income: Amount,
  outcome: Amount,
  changed: Int,
  incomeInstrument: Int,
  outcomeInstrument: Int,
  created: Int,
  originalPayee: nullable(Text),
  deleted: Flag,
  viewed: Flag,
  hold: nullable(Flag),
  qrCode: nullable(Text),
  source: nullable(Text),
  incomeAccount: nullable(Text),
  outcomeAccount: nullable(Text),
  comment: nullable(Text),
  payee: nullable(Text),
  opIncome: nullable(Amount),
  opOutcome: nullable(Amount),
  opIncomeInstrument: nullable(Int),
  opOutcomeInstrument: nullable(Int),
  latitude: nullable(Float),
  longitude: nullable(Float),
  merchant: nullable(Text),
  incomeBankID: nullable(Json.Verbatim),
  outcomeBankID: nullable(Json.Verbatim),
  reminderMarker: nullable(Text),
  tag: nullable(Json.Strings),
  // Not seen in ZenMoney's responses when null (unknown when set), so the key is written only
  // when set.
  mcc: Schema.optionalKey(nullable(Int)).pipe(
    Schema.decodeTo(
      nullable(Schema.Number),
      SchemaTransformation.transformOptional({
        decode: (mcc) => Option.some(Option.getOrNull(mcc)),
        encode: (mcc) => Option.filter(mcc, (value) => value !== null),
      }),
    ),
  ),
});
export type Transaction = typeof Transaction.Type;

// What a new object holds for a property its sender left out. The values are inferred from the
// objects ZenMoney sent back for the creations in the recordings.

const newLegs = {
  income: 0n,
  outcome: 0n,
  incomeAccount: null,
  outcomeAccount: null,
  incomeInstrument: 0,
  outcomeInstrument: 0,
  tag: null,
  merchant: null,
  payee: null,
  comment: null,
};

export const newAccount: Account = {
  id: "",
  user: 0,
  role: null,
  private: false,
  changed: 0,
  instrument: 0,
  title: "",
  startBalance: 0n,
  balance: 0n,
  type: "",
  company: null,
  enableCorrection: false,
  enableSMS: false,
  syncID: null,
  archive: false,
  inBalance: false,
  creditLimit: null,
  capitalization: null,
  percent: null,
  startDate: null,
  endDateOffset: null,
  endDateOffsetInterval: null,
  payoffStep: null,
  payoffInterval: null,
  savings: null,
  balanceCorrectionType: "request",
};

export const newTag: Tag = {
  id: "",
  user: 0,
  changed: 0,
  title: "",
  parent: null,
  showIncome: false,
  showOutcome: false,
  archive: false,
  budgetIncome: false,
  budgetOutcome: false,
  required: null,
  icon: null,
  color: null,
  picture: null,
  staticId: null,
};

export const newMerchant: Merchant = { id: "", user: 0, title: "", changed: 0, mcc: null };

export const newBudget: Budget = {
  user: 0,
  changed: 0,
  date: "",
  tag: null,
  income: 0n,
  outcome: 0n,
  incomeLock: false,
  outcomeLock: false,
  isIncomeForecast: false,
  isOutcomeForecast: false,
};

export const newReminder: Reminder = {
  id: "",
  user: 0,
  changed: 0,
  ...newLegs,
  notify: false,
  startDate: "",
  endDate: null,
  interval: null,
  step: null,
  points: [0],
};

export const newReminderMarker: ReminderMarker = {
  id: "",
  user: 0,
  changed: 0,
  ...newLegs,
  notify: false,
  reminder: "",
  date: "",
  state: "",
  isForecast: false,
};

export const newTransaction: Transaction = {
  id: "",
  user: 0,
  date: "",
  income: 0n,
  outcome: 0n,
  changed: 0,
  incomeInstrument: 0,
  outcomeInstrument: 0,
  created: 0,
  originalPayee: null,
  deleted: false,
  viewed: true,
  hold: null,
  qrCode: null,
  source: null,
  incomeAccount: null,
  outcomeAccount: null,
  comment: null,
  payee: null,
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
  latitude: null,
  longitude: null,
  merchant: null,
  incomeBankID: null,
  outcomeBankID: null,
  reminderMarker: null,
  tag: null,
  mcc: null,
};

/** Kinds in the order ZenMoney lists them in a response (probes 168, 215, 217). */
export const kinds = [
  "instrument",
  "country",
  "company",
  "user",
  "account",
  "tag",
  "budget",
  "merchant",
  "reminder",
  "reminderMarker",
  "transaction",
] as const;
export type Kind = (typeof kinds)[number];

export const isKind = (name: string): name is Kind => kinds.some((kind) => kind === name);

/** The kinds a client writes, in the order pushed arrays are applied: referenced objects first. */
export const writeOrder = [
  "user",
  "account",
  "tag",
  "merchant",
  "reminder",
  "reminderMarker",
  "transaction",
  "budget",
] as const;
export type WritableKind = (typeof writeOrder)[number];
