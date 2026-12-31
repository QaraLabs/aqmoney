import { not, useLiveQuery } from "@tanstack/react-db";
import { useMemo } from "react";

import type { Company } from "./schema.ts";
import { liveResult, useCollections } from "./session.ts";

export type { Company };

/** Active banks and payment organisations, keyed by ZenMoney company id. */
export function useCompanies() {
  const collections = useCollections();
  const { data, isPending } = liveResult(
    useLiveQuery({
      query: (q) =>
        collections
          ? q.from({ c: collections.company }).where(({ c }) => not(c.deleted))
          : undefined,
    }),
  );
  const byId = useMemo(
    (): ReadonlyMap<number, Company> | undefined => data && new Map(data.map((c) => [c.id, c])),
    [data],
  );
  return { data: byId, isPending };
}
