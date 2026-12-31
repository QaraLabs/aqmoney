import { shared } from "#/lib/shared.ts";

import { rowsResult, useRows } from "./rows.ts";
import type { Company } from "./schema.ts";

export type { Company };

const activeById = shared(
  (rows: ReadonlyArray<Company>): ReadonlyMap<number, Company> =>
    new Map(rows.flatMap((c) => (c.deleted ? [] : [[c.id, c]]))),
);

/** Active banks and payment organisations, keyed by ZenMoney company id. */
export function useCompanies() {
  const rows = useRows((all) => all.company);
  return rowsResult(rows && activeById(rows));
}
