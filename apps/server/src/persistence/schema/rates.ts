import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Exchange-rate history: the price of one unit of an instrument in RUB on a date, as the source
 * published it (`rates/Rates.ts`). An instrument other than RUB enters the dictionary once it has
 * a row here.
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
