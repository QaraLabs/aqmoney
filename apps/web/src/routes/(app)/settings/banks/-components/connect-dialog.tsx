import { useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import type { BankPlugin, BankPreference } from "#/shared/api/aqmoney/banks.ts";
import { useBanks } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { bankErrorMessage } from "./bank-error-message.ts";
import { bankName } from "./bank-name.ts";

// The fields are the plugin's own form, known only once a bank is picked, so the values are one
// record and the server checks them.
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const { plugins, connect } = useBanks();
  const [plugin, setPlugin] = useState<BankPlugin | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.banks_add()}</DialogTitle>
          <DialogDescription>{m.banks_add_description()}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (plugin) {
              connect.mutate({ plugin: plugin.id, preferences: values }, { onSuccess: onClose });
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="bank">{m.banks_bank()}</FieldLabel>
              <Combobox
                items={[...(plugins.data ?? [])].sort((a, b) =>
                  bankName(a).name.localeCompare(bankName(b).name),
                )}
                itemToStringLabel={(item: BankPlugin) => bankName(item).name}
                // people also know a bank by its plugin's id, such as "bcc"
                filter={(item: BankPlugin, query: string) =>
                  `${bankName(item).name} ${item.id}`.toLowerCase().includes(query.toLowerCase())
                }
                value={plugin}
                onValueChange={(next: BankPlugin | null) => {
                  setPlugin(next);
                  setValues({});
                }}
              >
                <ComboboxInput id="bank" />
                <ComboboxContent>
                  <ComboboxEmpty>{m.banks_none()}</ComboboxEmpty>
                  <ComboboxList>
                    {(item: BankPlugin) => (
                      <ComboboxItem key={item.id} value={item}>
                        <AccountGlyph type="checking" company={item.company} />
                        {[bankName(item).name, bankName(item).country].filter(Boolean).join(" · ")}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
            {plugin?.preferences?.map((field) => (
              <Preference
                key={`${plugin.id}-${field.key}`}
                field={field}
                value={values[field.key]}
                onChange={(value) => setValues((old) => ({ ...old, [field.key]: value }))}
              />
            ))}
            {connect.error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{bankErrorMessage(connect.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button type="submit" disabled={!plugin || connect.isPending}>
                {connect.isPending && <Spinner data-icon="inline-start" />}
                {m.banks_connect()}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Preference({
  field,
  value,
  onChange,
}: {
  field: BankPreference;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
}) {
  const id = `bank-${field.key}`;
  const label = field.title || field.key;
  if (field.kind === "checkbox") {
    return (
      <Field orientation="horizontal" className="justify-between">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Switch
          id={id}
          checked={value === undefined ? field.default === "true" : value === true}
          onCheckedChange={onChange}
        />
      </Field>
    );
  }
  const text = typeof value === "string" ? value : (field.default ?? "");
  const secret = field.inputType?.toLowerCase().includes("password") ?? false;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {field.kind === "list" ? (
        <Select items={field.options} value={text} onValueChange={(next) => onChange(next ?? "")}>
          <SelectTrigger id={id}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {field.options?.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          type={secret ? "password" : field.key === "startDate" ? "date" : "text"}
          autoComplete="off"
          required={field.required && !field.default}
          // a plugin's default date can be in a form the date input does not take
          value={field.key === "startDate" ? text.slice(0, 10) : text}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.message && <FieldDescription>{field.message}</FieldDescription>}
    </Field>
  );
}
