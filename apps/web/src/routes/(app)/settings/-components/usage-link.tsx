import { IoChevronForward } from "react-icons/io5";
import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { onlyFilter } from "@aqmoney/core/lib/transaction-filters.ts";
import type { RowFilter } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// How many transactions a category or a payee has, at the end of its row: the count opens them in
// Transactions. It stands beside the row, not in it, since the row is itself a link to the editor.

/** Names the period of the counts under it. */
export function UsageHeading() {
  return (
    <p className="text-right type-label font-normal text-muted-foreground">{m.period_all()}</p>
  );
}

export function UsageLink({
  name,
  count,
  filter,
  ...props
}: {
  /** The category or payee, for a screen reader: the count alone does not say whose it is. */
  name: string;
  count: number;
  filter: Pick<RowFilter, "key" | "values">;
} & Pick<React.ComponentProps<typeof Link>, "tabIndex" | "onFocus">) {
  const label = m.usage_transactions({ count });
  if (count === 0) {
    return (
      <span className="shrink-0 px-3 type-label font-normal text-muted-foreground">{label}</span>
    );
  }
  return (
    <Button
      variant="quiet"
      size="xs"
      aria-label={`${name}: ${label}`}
      render={<Link to="/transactions" search={onlyFilter(filter)} {...props} />}
      nativeButton={false}
    >
      {label}
      <IoChevronForward data-icon="inline-end" />
    </Button>
  );
}
