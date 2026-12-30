import { eq, useLiveQuery } from "@tanstack/react-db";
import { useMemo } from "react";

import type { Instrument } from "./schema.ts";
import { liveResult, useCollections } from "./session.ts";

export type { Instrument };

/** By numeric id: what `convert`, `sumConverted` and `formatMoney` in `#/lib/money` take. */
export function useInstruments() {
  const collections = useCollections();
  const { data, isPending } = liveResult(
    useLiveQuery({
      query: (q) => (collections ? q.from({ i: collections.instrument }) : undefined),
    }),
  );
  const byId = useMemo(
    (): ReadonlyMap<number, Instrument> | undefined => data && new Map(data.map((i) => [i.id, i])),
    [data],
  );
  return { data: byId, isPending };
}

export function useInstrument(id: number | undefined) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) =>
        collections && id !== undefined
          ? q
              .from({ i: collections.instrument })
              .where(({ i }) => eq(i.id, id))
              .findOne()
          : undefined,
    }),
  );
}
