import { useSelector } from "@tanstack/react-store";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { saveEvent } from "@aqmoney/core/events/use-events.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { lifeEvents } from "@aqmoney/core/lib/device-preferences.ts";
import type { LifeEvent } from "@aqmoney/core/lib/device-preferences.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Group } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useTyping } from "#/editor/amount-field.tsx";
import { FormSheet } from "#/editor/form-sheet.tsx";
import { DateRow, InputRow } from "#/editor/rows.tsx";
import { SwitchRow } from "#/components/setting-row.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** An event's name, days, people and budget. Without an `id` it is a new one. */
export default function EventFormScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const event = useSelector(lifeEvents.atom, (events) => events.find((each) => each.id === id));
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>
        {({ ledger }) => (event || !id ? <Form event={event} ledger={ledger} /> : <Gone />)}
      </WithLedger>
    </View>
  );
}

function Form({ event, ledger }: { event: LifeEvent | undefined; ledger: Ledger }) {
  const router = useRouter();
  const navigation = useNavigation();
  const locale = useLocale();
  const today = useToday();
  // the name comes first here, so the keypad waits for a tap on the budget
  const typing = useTyping(null);
  const instrument = event?.budget?.instrument ?? ledger.currency;
  const [initial] = useState(() => ({
    name: event?.name ?? "",
    participants: event?.participants.join(", ") ?? "",
    days: event?.days,
    budget: event?.budget ? amountInputText(event.budget.units, locale) : "",
  }));
  const [values, setValues] = useState(initial);
  const [tried, setTried] = useState(false);
  const change = (next: Partial<typeof values>) => setValues((before) => ({ ...before, ...next }));
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = values !== initial;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  const name = values.name.trim();
  const units = values.budget.trim() === "" ? null : evaluateAmount(values.budget);
  const wrong =
    values.budget.trim() === ""
      ? undefined
      : units === null || !Number.isSafeInteger(units)
        ? m.editor_problem_amount_invalid()
        : units <= 0
          ? m.editor_problem_amount_not_positive()
          : undefined;
  const submit = () => {
    if (!name || wrong) {
      refused();
      return setTried(true);
    }
    const { days } = values;
    // the two can be picked in either order
    const [from, to] = days ? [days.from, days.to].sort() : [];
    saveEvent({
      id: event?.id ?? crypto.randomUUID(),
      name,
      participants: [
        ...new Set(
          values.participants
            .split(",")
            .map((each) => each.trim())
            .filter(Boolean),
        ),
      ],
      budget: units === null ? null : { units, instrument },
      transactions: event?.transactions ?? [],
      ...(from && to && { days: { from, to } }),
      ...(event?.excluded && { excluded: event.excluded }),
    });
    succeeded();
    router.back();
  };
  const { days } = values;
  return (
    <FormSheet
      title={event ? m.projection_plan_edit() : m.projection_plan_new()}
      kinds={null}
      amount={{
        label: m.nav_budget(),
        value: values.budget,
        instrument,
        ledger,
        error: tried ? wrong : undefined,
        autoFocus: false,
        onChange: (budget) => change({ budget }),
        children: (
          <AppText size="sub" tone="muted">
            {m.nav_budget()}
          </AppText>
        ),
      }}
      typing={typing}
      onClose={() => router.back()}
      onSave={submit}
    >
      <Group sheet>
        <InputRow
          label={m.name_label()}
          value={values.name}
          error={tried && !name ? m.event_required() : undefined}
          onChangeText={(text) => change({ name: text })}
          onFocus={() => typing.setTyping(null)}
        />
      </Group>
      <Group sheet note={m.event_days_hint()}>
        <SwitchRow
          label={m.event_by_days()}
          value={days !== undefined}
          onChange={(on) => change({ days: on ? { from: today, to: today } : undefined })}
        />
        {days && (
          <DateRow
            label={m.event_first_day()}
            value={days.from}
            onChange={(from) => change({ days: { ...days, from } })}
          />
        )}
        {days && (
          <DateRow
            label={m.event_last_day()}
            value={days.to}
            onChange={(to) => change({ days: { ...days, to } })}
          />
        )}
      </Group>
      <Group sheet note={m.event_participants()}>
        <InputRow
          label={m.event_people()}
          value={values.participants}
          onChangeText={(text) => change({ participants: text })}
          onFocus={() => typing.setTyping(null)}
        />
      </Group>
    </FormSheet>
  );
}
