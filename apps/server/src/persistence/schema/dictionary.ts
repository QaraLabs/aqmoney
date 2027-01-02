// What every account is read with, the same for everyone: dictionary/Dictionary.ts.
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** The currencies (`instrument`), countries and banks (`company`), each the JSON an app is given. */
export const dictionary = sqliteTable(
  "dictionary",
  {
    kind: text("kind", { enum: ["instrument", "country", "company"] }).notNull(),
    id: text("id").notNull(),
    data: text("data").notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.id] })],
);

/**
 * The price of one unit of a currency in RUB on a date, as its source published it (rates/Rates.ts). A currency other
 * than RUB is in the dictionary once it has a row here.
 */
export const rates = sqliteTable(
  "rates",
  {
    instrument: integer("instrument").notNull(),
    /** YYYY-MM-DD */
    date: text("date").notNull(),
    /** Decimal text from the source. */
    rate: text("rate").notNull(),
  },
  (table) => [primaryKey({ columns: [table.instrument, table.date] })],
);
