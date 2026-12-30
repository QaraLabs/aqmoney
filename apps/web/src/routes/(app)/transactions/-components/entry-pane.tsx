import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Pane } from "#/components/page.tsx";
import { TransactionEditor } from "#/features/transaction-editor/index.ts";
import type { EditorValues } from "#/features/transaction-editor/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";

const route = getRouteApi("/(app)/transactions/");

// The advanced view's pane, on the right of the table where the editor opens in the standard view: the new-transaction form, always there, or the
// transaction `open` names while one is open. A save starts the next one at once, on the same kind,
// accounts and date, its amount focused; N (`open=new`) brings focus back to the amount.
export function EntryPane({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const { open, copy, kind } = search;
  const account = soleAccount(search, ledger.joined);
  const navigate = route.useNavigate();
  const pane = useRef<HTMLDivElement>(null);
  // a new key per saved transaction starts the next one afresh
  const [entry, setEntry] = useState<{ count: number; start?: Partial<EditorValues> }>({
    count: 0,
    start: kind && { kind },
  });
  const editing = open !== undefined && open !== "new";

  // `open=new` is a request to type a new one, and the form is already here: focus it
  useEffect(() => {
    if (open !== "new") {
      return;
    }
    pane.current?.querySelector<HTMLInputElement>("#editor-amount")?.focus();
    void navigate({
      search: (prev) => ({ ...prev, open: undefined, kind: undefined }),
      replace: true,
    });
  }, [open, navigate]);

  return (
    <Pane ref={pane}>
      {editing ? (
        <TransactionEditor
          key={`edit:${open}`}
          ledger={ledger}
          open={open}
          account={account}
          onClose={() => void navigate({ search: (prev) => ({ ...prev, open: undefined }) })}
        />
      ) : (
        <TransactionEditor
          key={`new:${copy ?? ""}:${entry.count}`}
          ledger={ledger}
          open="new"
          copy={copy}
          account={account}
          start={entry.start}
          onClose={() => {}}
          onSaved={(values) => {
            setEntry({
              count: entry.count + 1,
              start: {
                kind: values.kind,
                account: values.account,
                from: values.from,
                to: values.to,
                date: values.date,
              },
            });
            if (copy) {
              void navigate({ search: (prev) => ({ ...prev, copy: undefined }) });
            }
          }}
        />
      )}
    </Pane>
  );
}
