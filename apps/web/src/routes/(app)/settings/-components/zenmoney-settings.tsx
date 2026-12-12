import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { currencyName } from "#/lib/currency-name.ts";
import { useSaveUser, type User } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

// The main currency and the day months start on: ZenMoney's own settings, kept on the user row, so a
// change here reaches the user's other ZenMoney apps. Each saves as soon as it is picked; every
// screen reads both from the user collection and redraws in place.

const FIRST_DAY = 1;
const LAST_DAY = 31;

export function ZenMoneySettings() {
  const state = useLedger();
  const save = useSaveUser();
  const ledger = state.ledger;
  if (!ledger) return null;

  const update = (patch: Partial<Pick<User, "currency" | "monthStartDay">>) =>
    save.mutate(
      { ...ledger.user, ...patch },
      {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      },
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_zenmoney()}</CardTitle>
        <CardDescription>{m.settings_zenmoney_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-5">
          <MainCurrencyField ledger={ledger} onPick={(currency) => update({ currency })} />
          <MonthStartField
            day={ledger.user.monthStartDay}
            onChange={(monthStartDay) => update({ monthStartDay })}
          />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

function MainCurrencyField({
  ledger,
  onPick,
}: {
  ledger: Ledger;
  onPick: (currency: number) => void;
}) {
  const locale = getLocale();
  const ids = [...ledger.instruments.values()]
    .sort((a, b) => a.shortTitle.localeCompare(b.shortTitle))
    .map((i) => i.id);
  const label = (id: number) => {
    const instrument = ledger.instruments.get(id);
    return instrument ? `${instrument.shortTitle} · ${currencyName(instrument, locale)}` : "";
  };

  return (
    <Field orientation="responsive" className="justify-between">
      <FieldContent>
        <FieldLabel htmlFor="main-currency">{m.settings_main_currency()}</FieldLabel>
        <FieldDescription>{m.settings_main_currency_description()}</FieldDescription>
      </FieldContent>
      <Combobox
        items={ids}
        itemToStringLabel={label}
        value={ledger.currency}
        onValueChange={(next: number | null) => {
          if (next !== null && next !== ledger.currency) onPick(next);
        }}
      >
        {/* the field sets its controls to auto width beside the label; a currency name needs more */}
        <ComboboxInput id="main-currency" className="w-full sm:min-w-80" />
        <ComboboxContent>
          <ComboboxEmpty>{m.settings_main_currency_empty()}</ComboboxEmpty>
          <ComboboxList>
            {(id: number) => (
              <ComboboxItem key={id} value={id}>
                {label(id)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}

/** A day of the month, 1 to 31: the buttons step it, typing sets it when the field is left or Enter is pressed. */
function MonthStartField({ day, onChange }: { day: number; onChange: (day: number) => void }) {
  const [draft, setDraft] = useState(String(day));
  // a new day from a step, a sync or another tab replaces what is in the field
  const [shown, setShown] = useState(day);
  if (shown !== day) {
    setShown(day);
    setDraft(String(day));
  }
  const commit = (next: number) => {
    const clamped = Math.min(Math.max(Math.round(next), FIRST_DAY), LAST_DAY);
    setDraft(String(clamped));
    if (clamped !== day) onChange(clamped);
  };
  const typed = () => {
    const next = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(next)) setDraft(String(day));
    else commit(next);
  };

  return (
    <Field orientation="responsive" className="justify-between">
      <FieldContent>
        <FieldLabel htmlFor="month-start-day">{m.settings_month_start()}</FieldLabel>
        <FieldDescription>{m.settings_month_start_description()}</FieldDescription>
      </FieldContent>
      <InputGroup className="w-full sm:w-36">
        <InputGroupAddon>
          <InputGroupButton
            size="icon-xs"
            aria-label={m.settings_month_start_earlier()}
            disabled={day <= FIRST_DAY}
            onClick={() => commit(day - 1)}
          >
            <MinusIcon />
          </InputGroupButton>
        </InputGroupAddon>
        <InputGroupInput
          id="month-start-day"
          inputMode="numeric"
          autoComplete="off"
          className="text-center tabular-nums"
          value={draft}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
          onBlur={typed}
          onKeyDown={(event) => {
            if (event.key === "Enter") typed();
          }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={m.settings_month_start_later()}
            disabled={day >= LAST_DAY}
            onClick={() => commit(day + 1)}
          >
            <PlusIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}
