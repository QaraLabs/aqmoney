import type { Ledger } from "#/hooks/use-ledger.ts";
import { ENTITY_NAMES } from "#/shared/api/zenmoney/schema.ts";
import type { EntityName } from "#/shared/api/zenmoney/schema.ts";
import { m } from "#/shared/i18n/messages.js";

import { csvText } from "./csv.ts";
import { toDecimalString, toUnits } from "./money.ts";

// What Settings, Export offers besides the transactions CSV, all built in the browser from the replica.
// The CSVs follow the rules of `transactions-csv.ts`: plain decimals with a point, the currency in its
// own column, nothing converted. The backup is the replica itself, row by row, so nothing is lost.

const byTitle = (a: { readonly title: string }, b: { readonly title: string }) =>
  a.title.localeCompare(b.title);
const flag = (value: boolean | null) => (value ? "1" : "0");

/** Every account, archived too, by title; a balance is in the account's own currency. */
export function accountsCsv(ledger: Ledger): string {
  return csvText([
    [
      m.export_csv_account(),
      m.export_csv_account_type(),
      m.export_csv_currency(),
      m.export_csv_balance(),
      m.export_csv_savings(),
      m.export_csv_in_balance(),
      m.export_csv_archived(),
    ],
    ...[...ledger.accountsById.values()]
      .sort(byTitle)
      .map((a) => [
        a.title,
        a.type,
        ledger.currencyOf(a.instrument).shortTitle,
        toDecimalString(toUnits(a.balance)),
        flag(a.savings),
        flag(a.inBalance),
        flag(a.archive),
      ]),
  ]);
}

/** Every category, archived too, as `Parent / Child`, so a parent comes before its children. */
export function categoriesCsv(ledger: Ledger): string {
  const path = (tag: { readonly title: string; readonly parent: string | null }) => {
    const parent = tag.parent === null ? undefined : ledger.tagsById.get(tag.parent);
    return parent ? `${parent.title} / ${tag.title}` : tag.title;
  };
  return csvText([
    [
      m.export_csv_category(),
      m.export_csv_for_income(),
      m.export_csv_for_expenses(),
      m.export_csv_archived(),
    ],
    ...ledger.tags
      .map((t) => ({ t, path: path(t) }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .map(({ t, path }) => [path, flag(t.showIncome), flag(t.showOutcome), flag(t.archive)]),
  ]);
}

export function payeesCsv(ledger: Ledger): string {
  return csvText([
    [m.export_csv_payee(), m.export_csv_mcc()],
    ...[...ledger.merchants].sort(byTitle).map((p) => [p.title, p.mcc === null ? "" : `${p.mcc}`]),
  ]);
}

/**
 * ZenMoney's two public dictionaries are left out: every ZenMoney account has the same ones. The
 * currencies stay, because an account refers to one by an id that only means something with them.
 */
const dictionaries = new Set<EntityName>(["country", "company"]);

/**
 * The whole replica as one JSON file, each row as ZenMoney stores it (unknown fields included), so
 * a copy can be read back by anything that speaks ZenMoney's diff. `version` is ours: it changes
 * when this layout does.
 */
export function backupJson(
  rows: (name: EntityName) => ReadonlyArray<unknown>,
  exportedAt: Date,
): string {
  return JSON.stringify({
    format: "aqmoney-backup",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    entities: Object.fromEntries(
      ENTITY_NAMES.filter((name) => !dictionaries.has(name)).map((name) => [name, rows(name)]),
    ),
  });
}
