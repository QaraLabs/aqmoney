import { useSelector } from "@tanstack/react-store";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** One currency out of all ZenMoney knows, by its code and its name in the reader's language. */
export function CurrencyCombobox({
  id,
  instruments,
  value,
  onValueChange,
  className = "w-full",
}: {
  id: string;
  instruments: ReadonlyMap<number, Instrument>;
  value: number;
  onValueChange: (instrument: number) => void;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const ids = [...instruments.values()]
    .sort((a, b) => a.shortTitle.localeCompare(b.shortTitle))
    .map((instrument) => instrument.id);
  const label = (instrumentId: number) => {
    const instrument = instruments.get(instrumentId);
    return instrument ? `${instrument.shortTitle} · ${currencyName(instrument, locale)}` : "";
  };
  return (
    <Combobox
      items={ids}
      itemToStringLabel={label}
      value={value}
      onValueChange={(next: number | null) => {
        if (next !== null && next !== value) {
          onValueChange(next);
        }
      }}
    >
      <ComboboxInput id={id} className={className} />
      <ComboboxContent>
        <ComboboxEmpty>{m.settings_main_currency_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(instrumentId: number) => (
            <ComboboxItem key={instrumentId} value={instrumentId}>
              {label(instrumentId)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
