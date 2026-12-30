import { useState } from "react";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { toDraft } from "@aqmoney/core/transaction-editor/draft.ts";
import type { EditorField, EditorValues } from "@aqmoney/core/transaction-editor/draft.ts";

import { refused } from "#/lib/haptics.ts";

import { problemMessage } from "./problem.ts";

/** What a form holds and what is wrong with it, said once Save is pressed. */
export function useEntry<V extends EditorValues>(initial: () => V, ledger: Ledger) {
  const [values, setValues] = useState(initial);
  const [problem, setProblem] = useState<{ field: EditorField; message: string } | null>(null);
  const change = (next: Partial<V>) => {
    setProblem(null);
    setValues((prev) => ({ ...prev, ...next }));
  };
  /** The draft to save; undefined, with the problem shown at its field, when there is one. */
  const draft = (from: EditorValues = values) => {
    const result = toDraft(from, ledger);
    if (result.ok) {
      return result.draft;
    }
    refused();
    setProblem({ field: result.field, message: problemMessage(result.problem) });
    return undefined;
  };
  const errorAt = (field: EditorField) => (problem?.field === field ? problem.message : undefined);
  return { values, change, draft, errorAt };
}
