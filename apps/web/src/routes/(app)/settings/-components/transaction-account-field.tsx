import { useSelector } from "@tanstack/react-store";

import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Field, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export function TransactionAccountField() {
  const { ledger } = useLedger();
  const configured = useSelector(transactionAccount.atom);
  if (!ledger) {
    return null;
  }

  const items = [
    { value: "", label: m.settings_transaction_account_auto() },
    ...shownAccounts(ledger.accounts, ledger.joined)
      .filter((account) => account.type !== "debt")
      .map((account) => ({ value: account.id, label: account.title })),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_transaction_entry()}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field orientation="responsive" className="justify-between">
            <FieldLabel htmlFor="transaction-account">
              {m.settings_transaction_account()}
            </FieldLabel>
            <Select
              items={items}
              value={items.some((item) => item.value === configured) ? configured : ""}
              onValueChange={(value: string | null) => transactionAccount.set(value ?? "")}
            >
              <SelectTrigger id="transaction-account" className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
