import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { LedgerError } from "#/components/ledger-error.tsx";
import { PageBack } from "#/components/page-back.tsx";
import { Page, PageHeader, PageHeaderTitle, PageToolbar } from "#/components/page.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BudgetCard } from "../../-components/budget-card.tsx";

const route = getRouteApi("/(app)/budget/unplanned/");

export function UnplannedPage() {
  const search = route.useSearch();
  const state = useLedger();
  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/budget" search={search} />} />
        <PageHeaderTitle>
          <span className="truncate">{m.budget_unplanned()}</span>
        </PageHeaderTitle>
      </PageHeader>
      {state.status === "ready" ? (
        <Unplanned ledger={state.ledger} />
      ) : state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : (
        <Card aria-busy aria-label={m.status_loading()}>
          <CardContent>
            <RowsSkeleton count={6} compact />
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

function Unplanned({ ledger }: { ledger: Ledger }) {
  const { month: asked, kind = "expense" } = route.useSearch();
  const locale = useSelector(localeAtom);
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const month = asked ?? now;
  const base = ledger.instruments.get(ledger.currency);
  return (
    <>
      <PageToolbar className="type-label text-muted-foreground">
        {formatMonth(month, locale)}
      </PageToolbar>
      {base && (
        <BudgetCard
          ledger={ledger}
          base={base}
          month={month}
          kind={kind}
          filters={undefined}
          only="unplanned"
        />
      )}
    </>
  );
}
