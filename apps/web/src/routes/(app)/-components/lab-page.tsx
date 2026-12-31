import { Link } from "@tanstack/react-router";
import { LedgerError } from "#/components/ledger-error.tsx";
import { PageBack } from "#/components/page-back.tsx";
import { Page, PageHeader, PageHeaderTitle, PageHeaderControls } from "#/components/page.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export interface LabData {
  ledger: Ledger;
  base: Instrument;
  transactions: ReadonlyArray<Transaction>;
  today: string;
}

// These reports use the whole ledger, regardless of the sidebar account selection.
export function LabPage({
  title,
  content: Content,
}: {
  title: string;
  content: React.ComponentType<LabData>;
}) {
  const state = useLedger();
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const { data } = useTransactions();
  const today = useToday();
  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/analytics" />} />
        <PageHeaderTitle>{title}</PageHeaderTitle>
        <PageHeaderControls>
          <Badge variant="secondary">{m.projection_experimental()}</Badge>
        </PageHeaderControls>
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : state.ledger && base && data ? (
        <Content ledger={state.ledger} base={base} transactions={data} today={today} />
      ) : (
        <Card aria-busy aria-label={m.status_loading()}>
          <CardContent>
            <RowsSkeleton count={6} />
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
