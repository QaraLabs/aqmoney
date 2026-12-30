import { useSelector } from "@tanstack/react-store";

import { Field, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { CURRENCY_FORMATS, formatMoney, money } from "@aqmoney/core/lib/money.ts";
import type { CurrencyFormat } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// How every amount is written, kept on this device. Each fixed format is shown as itself, a live
// example in the reader's main currency; picking one re-renders every amount in place.

const EXAMPLE = 123_456.78;

export function CurrencyFormatField() {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const state = useLedger();
  const currency = state.ledger?.currencyOf(state.ledger.currency) ?? { shortTitle: "KZT" };
  const example = money(EXAMPLE, state.ledger?.currency ?? 0);
  const label = (option: CurrencyFormat) =>
    option === "auto"
      ? m.settings_currency_format_auto()
      : formatMoney(example, currency, locale, { format: option });
  const items = CURRENCY_FORMATS.map((option) => ({ value: option, label: label(option) }));

  return (
    <Field orientation="responsive" className="justify-between">
      <FieldLabel htmlFor="currency-format">{m.settings_currency_format()}</FieldLabel>
      <Select
        items={items}
        value={format}
        onValueChange={(next: CurrencyFormat | null) => next && currencyFormat.set(next)}
      >
        <SelectTrigger id="currency-format" className="w-full tabular-nums sm:w-72">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} className="tabular-nums">
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
