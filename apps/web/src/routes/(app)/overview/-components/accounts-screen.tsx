import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import {
  IoAlertCircle,
  IoChevronForward,
  IoEye,
  IoEyeOff,
  IoPieChart,
  IoSettings,
  IoSparkles,
} from "react-icons/io5";

import {
  AccountsList,
  AccountsReportDialog,
  useAccountsPanel,
} from "#/components/blocks/accounts-panel/index.ts";
import { LedgerError } from "#/components/ledger-error.tsx";
import { useShown } from "#/components/layout-parts.ts";
import { Amount } from "#/components/money/amount.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useScreens, wrappedLink } from "#/hooks/use-screens.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import {
  currencyFormat,
  hiddenGroups,
  setGroupHidden,
} from "@aqmoney/core/lib/device-preferences.ts";
import { LABS } from "@aqmoney/core/lib/layout.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import { agendaOf } from "@aqmoney/core/schedule/agenda.ts";

// A phone's first screen (DESIGN.md, Phones), in the place of the Overview: what is on the accounts,
// what of it can be spent, what was missed, then every account. The screens that are not on the bar
// are at the end of it.

/** The screens the bar has no room for. */
const ELSEWHERE = new Set(["networth", "schedule", ...LABS]);

export function AccountsScreen() {
  const state = useLedger();
  if (state.status === "ready") {
    return <Accounts ledger={state.ledger} />;
  }
  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.accounts_title()}</PageHeaderTitle>
        <SettingsLink />
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : (
        <Card aria-busy aria-label={m.status_loading()}>
          <CardContent>
            <RowsSkeleton count={8} />
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

function SettingsLink() {
  return (
    <Button
      variant="quiet"
      size="icon-header"
      className="-mr-2.5"
      aria-label={m.nav_settings()}
      role="link"
      nativeButton={false}
      render={<Link to="/settings" />}
    >
      <IoSettings />
    </Button>
  );
}

function Accounts({ ledger }: { ledger: Ledger }) {
  const panel = useAccountsPanel(ledger);
  const isShown = useShown("panel");
  const hidden = useSelector(hiddenGroups.atom).includes("accounts");
  const [reporting, setReporting] = useState(false);
  const base = ledger.instruments.get(ledger.currency);
  const balance = panel.balance.money;
  return (
    <Page>
      <PageHeader>
        {isShown("balance") ? (
          <PageHeaderTitle className="flex-col items-start">
            <Amount
              value={balance}
              currency={ledger.currencyOf(ledger.currency)}
              // dots keep no sign, so no red either
              tone={balance.units < 0 && !hidden ? "negative" : "plain"}
              hidden={hidden}
              size="headline"
            />
            <span className="type-label font-normal text-muted-foreground">
              {m.accounts_balance()}
            </span>
          </PageHeaderTitle>
        ) : (
          <PageHeaderTitle>{m.accounts_title()}</PageHeaderTitle>
        )}
        <Button
          variant="quiet"
          size="icon-header"
          aria-label={m.accounts_hide_accounts()}
          aria-pressed={hidden}
          onClick={() => setGroupHidden("accounts", !hidden)}
        >
          {hidden ? <IoEyeOff /> : <IoEye />}
        </Button>
        <Button
          variant="quiet"
          size="icon-header"
          aria-label={m.accounts_report_title()}
          onClick={() => setReporting(true)}
        >
          <IoPieChart />
        </Button>
        <SettingsLink />
      </PageHeader>
      <AccountsReportDialog
        ledger={ledger}
        debts={panel.debts}
        open={reporting}
        onOpenChange={setReporting}
      />
      <Card>
        <CardContent className="list-bleed -my-3 flex flex-col">
          {base && <SafeToSpend ledger={ledger} base={base} />}
          <Missed ledger={ledger} />
        </CardContent>
      </Card>
      <AccountsList ledger={ledger} panel={panel} />
      <Elsewhere />
    </Page>
  );
}

/** What can still be spent this month, as Budget opens with it. */
function SafeToSpend({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const month = useCurrentMonth(ledger.user.monthStartDay);
  const { series } = useTrajectory({ ledger, base, month });
  const currency = ledger.currencyOf(ledger.currency);
  const figures = series?.figures;
  return (
    <Row render={<Link to="/budget" />}>
      <RowContent>
        <RowTitle>{m.plan_safe()}</RowTitle>
        {figures?.perDay && (
          <RowDescription>
            {m.plan_safe_per_day({
              amount: formatMoney(figures.perDay, currency, locale, { format }),
            })}
          </RowDescription>
        )}
      </RowContent>
      <RowTrailing>
        {figures ? (
          <Amount
            value={figures.safe}
            currency={currency}
            size="title"
            tone={figures.safe.units < 0 ? "negative" : "plain"}
          />
        ) : (
          <Skeleton className="h-5 w-24" />
        )}
      </RowTrailing>
      <IoChevronForward aria-hidden className="-ml-2 size-4 shrink-0 text-faint" />
    </Row>
  );
}

/** Planned operations whose day went by unrecorded, while there are any. */
function Missed({ ledger }: { ledger: Ledger }) {
  const markers = useReminderMarkers().data;
  const today = useToday();
  const missed = useMemo(
    () =>
      markers
        ? agendaOf(markers, {
            today,
            context: {
              currency: ledger.currency,
              rates: ledger.instruments,
              accountsById: ledger.accountsById,
            },
            matches: () => true,
          }).missed.length
        : 0,
    [markers, today, ledger],
  );
  return (
    missed > 0 && (
      <Row density="compact" render={<Link to="/schedule" />}>
        <IoAlertCircle aria-hidden className="size-5 shrink-0 text-caution" />
        <RowContent>
          <RowTitle className="text-caution">{`${m.plan_missed_title()} · ${missed}`}</RowTitle>
        </RowContent>
        <IoChevronForward aria-hidden className="size-4 shrink-0 text-faint" />
      </Row>
    )
  );
}

function Elsewhere() {
  const screens = useScreens().filter(({ id }) => ELSEWHERE.has(id));
  const wrapped = wrappedLink();
  const links = [
    ...screens.map(({ id, icon, label, link }) => ({
      id,
      icon,
      label,
      render: <Link to={link.to} />,
    })),
    ...(wrapped
      ? [
          {
            id: "wrapped",
            icon: IoSparkles,
            label: wrapped.label,
            render: <Link to="/wrapped" search={wrapped.search} />,
          },
        ]
      : []),
  ];
  return (
    <Card role="navigation" aria-label={m.nav_more()}>
      <CardContent className="list-bleed -my-3 flex flex-col">
        {links.map(({ id, icon: Icon, label, render }) => (
          <Row key={id} density="compact" className="min-h-13" render={render}>
            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <RowContent>
              <RowTitle>{label}</RowTitle>
            </RowContent>
            <IoChevronForward aria-hidden className="size-4 shrink-0 text-faint" />
          </Row>
        ))}
      </CardContent>
    </Card>
  );
}
