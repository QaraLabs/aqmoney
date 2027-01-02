import { IoAdd, IoRemove } from "react-icons/io5";
import { useState } from "react";

import { CurrencyCombobox } from "#/components/currency-combobox.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Field, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useSaveUser } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import type { User } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { CurrencyFormatField } from "./currency-format-field.tsx";

// The main currency and the day months start on: ZenMoney's own settings, kept on the user row, so a
// change here reaches the user's other ZenMoney apps. Each saves as soon as it is picked; every
// screen reads both from the user collection and redraws in place. How amounts are written stands with them.

const FIRST_DAY = 1;
const LAST_DAY = 31;

export function ZenMoneySettings() {
  const state = useLedger();
  const save = useSaveUser();
  const ledger = state.ledger;
  if (!ledger) {
    return null;
  }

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
      <CardContent>
        <FieldGroup className="gap-5">
          <MainCurrencyField ledger={ledger} onPick={(currency) => update({ currency })} />
          <CurrencyFormatField />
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
  return (
    <Field orientation="responsive" className="justify-between">
      <FieldLabel htmlFor="main-currency">{m.settings_main_currency()}</FieldLabel>
      <CurrencyCombobox
        id="main-currency"
        instruments={ledger.instruments}
        value={ledger.currency}
        onValueChange={onPick}
        // the field sets its controls to auto width beside the label; a currency name needs more
        className="w-full sm:min-w-80"
      />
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
    if (clamped !== day) {
      onChange(clamped);
    }
  };
  const typed = () => {
    const next = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(next)) {
      setDraft(String(day));
    } else {
      commit(next);
    }
  };

  return (
    <Field orientation="responsive" className="justify-between">
      <FieldLabel htmlFor="month-start-day">{m.settings_month_start()}</FieldLabel>
      <InputGroup className="w-full sm:w-36">
        <InputGroupAddon>
          <InputGroupButton
            size="icon-xs"
            aria-label={m.settings_month_start_earlier()}
            disabled={day <= FIRST_DAY}
            onClick={() => commit(day - 1)}
          >
            <IoRemove />
          </InputGroupButton>
        </InputGroupAddon>
        <InputGroupInput
          id="month-start-day"
          inputMode="numeric"
          autoComplete="off"
          className="text-center tabular-nums"
          value={draft}
          onChange={(event) => setDraft(event.target.value.replaceAll(/\D/g, ""))}
          onBlur={typed}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              typed();
            }
          }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={m.settings_month_start_later()}
            disabled={day >= LAST_DAY}
            onClick={() => commit(day + 1)}
          >
            <IoAdd />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}
