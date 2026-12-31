import { shared } from "#/lib/shared.ts";

import { rowsResult, useRows } from "./rows.ts";
import type { Instrument } from "./schema.ts";

export type { Instrument };

const byId = shared(
  (rows: ReadonlyArray<Instrument>): ReadonlyMap<number, Instrument> =>
    new Map(rows.map((i) => [i.id, i])),
);

/** By numeric id: what `convert`, `sumConverted` and `formatMoney` in `#/lib/money` take. */
export function useInstruments() {
  const rows = useRows((all) => all.instrument);
  return rowsResult(rows && byId(rows));
}
