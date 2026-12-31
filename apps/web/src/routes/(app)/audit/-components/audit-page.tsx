import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { IoChevronForward } from "react-icons/io5";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardTitle,
  CardDescription,
  CardHeader,
  CardContent,
} from "#/components/ui/card.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { auditDismissed, expectedRefunds } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { flowOf } from "@aqmoney/core/lib/ledger.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import { LabPage } from "../../-components/lab-page.tsx";
import type { LabData } from "../../-components/lab-page.tsx";
import { PurchasePicker } from "../../-components/purchase-picker.tsx";
import { audit } from "../-lib/audit.ts";
import type { Finding } from "../-lib/audit.ts";

const route = getRouteApi("/(app)/audit/");

export function AuditPage() {
  return <LabPage title={m.nav_audit()} content={Audit} />;
}

function Audit({ ledger, transactions, today }: LabData) {
  const { dismissed = false } = route.useSearch();
  const expected = useSelector(expectedRefunds.atom);
  const ignored = useSelector(auditDismissed.atom);
  const [picking, setPicking] = useState(false);
  const findings = useMemo(
    () => audit(transactions, ledger, today, expected),
    [transactions, ledger, today, expected],
  );
  const hidden = new Set(ignored);
  const visible = findings.filter((f) => hidden.has(f.id) === dismissed);
  const groups = [
    ["refund", m.audit_refunds(), m.audit_refunds_hint()],
    ["duplicate", m.audit_duplicates(), m.audit_duplicates_hint()],
    ["transfer", m.audit_transfers(), m.audit_transfers_hint()],
    ["large", m.audit_large(), m.audit_large_hint()],
    ["payee", m.audit_payees(), m.audit_payees_hint()],
  ] as const;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            {dismissed ? m.audit_hidden() : m.audit_review()} · {visible.length}
          </CardTitle>
          <CardDescription>{m.audit_about()}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setPicking(true)}>
            {m.audit_wait()}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            role="link"
            nativeButton={false}
            render={
              <Link
                to="/audit"
                search={(prev) => ({ ...prev, dismissed: dismissed ? undefined : true })}
              />
            }
          >
            {dismissed ? m.audit_review() : m.audit_hidden()} · {findings.length - visible.length}
          </Button>
        </CardContent>
        {!visible.length && (
          <p className="type-body text-muted-foreground">
            {dismissed ? m.audit_none_hidden() : m.audit_empty()}
          </p>
        )}
      </Card>
      {groups.map(([kind, title, hint]) => {
        const items = visible.filter((f) => f.kind === kind);
        return (
          items.length > 0 && (
            <FindingGroup
              key={kind}
              ledger={ledger}
              items={items}
              title={title}
              hint={hint}
              dismissed={dismissed}
            />
          )
        );
      })}
      <p className="type-label text-muted-foreground max-sm:py-4">{m.lab_local()}</p>
      {picking && (
        <PurchasePicker
          title={m.audit_wait()}
          ledger={ledger}
          transactions={transactions.filter((t) => {
            const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
            return t.date <= today && flow?.side === "expense" && !flow.refund;
          })}
          initial={expected}
          onSave={(ids) => {
            expectedRefunds.set(ids);
            const added = new Set(ids.filter((id) => !expected.includes(id)));
            auditDismissed.set(
              ignored.filter(
                (key) => !key.startsWith("refund:") || !key.split(":").some((id) => added.has(id)),
              ),
            );
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function FindingGroup({
  ledger,
  items,
  title,
  hint,
  dismissed,
}: {
  ledger: Ledger;
  items: Array<Finding>;
  title: string;
  hint: string;
  dismissed: boolean;
}) {
  const [limit, setLimit] = useState(5);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {title} · {items.length}
        </CardTitle>
        <CardDescription>{hint}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {items.slice(0, limit).map((finding) => {
          const { id, rows, merchants, median } = finding;
          return (
            <div key={id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="type-label text-muted-foreground">
                  {rows[0] && formatDate(rows[0].date, getLocale())}
                  {median && (
                    <>
                      {" "}
                      · {m.audit_median()}{" "}
                      <Amount
                        value={median}
                        currency={ledger.currencyOf(median.instrument)}
                        tone="muted"
                        size="label"
                      />
                    </>
                  )}
                  {finding.kind === "refund" && (
                    <> · {rows.length > 1 ? m.audit_match() : m.audit_pending()}</>
                  )}
                  {merchants && m.merge_into()}
                </span>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    const rest = auditDismissed.atom.get().filter((key) => key !== id);
                    auditDismissed.set(dismissed ? rest : [...rest, id]);
                  }}
                >
                  {dismissed ? m.audit_restore() : m.audit_dismiss()}
                </Button>
              </div>
              <div className="list-bleed">
                {rows.map((t) => (
                  <TransactionRow
                    key={t.id}
                    transaction={t}
                    ledger={ledger}
                    render={<Link to="/transactions" search={{ open: t.id }} />}
                  />
                ))}
                {merchants?.map((merchant) => (
                  <Row
                    key={merchant.id}
                    density="compact"
                    render={<Link to="/settings/payees" search={{ open: merchant.id }} />}
                  >
                    <RowContent>
                      <RowTitle>{merchant.title}</RowTitle>
                    </RowContent>
                    <RowTrailing>
                      <IoChevronForward aria-hidden />
                    </RowTrailing>
                  </Row>
                ))}
              </div>
            </div>
          );
        })}
        {items.length > limit && (
          <Button variant="ghost" onClick={() => setLimit(limit + 5)}>
            {m.nav_more()}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
