import { MenuView } from "@react-native-menu/menu";
import { useSelector } from "@tanstack/react-store";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { projection } from "@aqmoney/core/lib/device-preferences.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { amountInputText, evaluateAmount, negate } from "@aqmoney/core/lib/money.ts";
import { monthSchema, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Plan } from "@aqmoney/core/projections/projection.ts";
import { savePlans, SPANS } from "@aqmoney/core/projections/use-projection.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { AMOUNT, useTyping } from "#/editor/amount-field.tsx";
import { FormSheet } from "#/editor/form-sheet.tsx";
import { FormRow, InputRow } from "#/editor/rows.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Something the reader tries on Projections: `id` opens it, "new" starts one. */
export default function WhatIfScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const plans = useSelector(projection.atom, (kept) => kept.plans);
  // kept as it was opened: deleting takes it away while the form is still closing
  const [plan] = useState(() => plans.find((each) => each.id === id));
  return (
    <View style={{ flex: 1, backgroundColor: theme.sheet }}>
      <WithLedger>
        {({ ledger }) =>
          plan || id === "new" ? <Form plan={plan} plans={plans} ledger={ledger} /> : <Gone />
        }
      </WithLedger>
    </View>
  );
}

const REPEATS = { once: m.plan_repeat_once, month: m.plan_repeat_month } as const;

function Form({
  plan,
  plans,
  ledger,
}: {
  plan: Plan | undefined;
  plans: ReadonlyArray<Plan>;
  ledger: Ledger;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const locale = useLocale();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const typing = useTyping(plan ? null : AMOUNT);
  const instrument = plan?.amount.instrument ?? ledger.currency;
  const [initial] = useState(() => ({
    direction: plan && plan.amount.units > 0 ? ("in" as const) : ("out" as const),
    amount: plan ? amountInputText(Math.abs(plan.amount.units), locale) : "",
    name: plan?.name ?? "",
    repeat: plan?.repeat ?? "once",
    month: plan?.month ?? shiftMonth(now, 3),
  }));
  const [values, setValues] = useState(initial);
  const [tried, setTried] = useState(false);
  const change = (next: Partial<typeof values>) => setValues((before) => ({ ...before, ...next }));
  // a pull on the sheet does not throw away what was typed; the close button does
  const dirty = values !== initial;
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty]);

  const units = evaluateAmount(values.amount);
  const name = values.name.trim();
  const wrong =
    units === null
      ? m.editor_problem_amount_invalid()
      : units <= 0
        ? m.editor_problem_amount_not_positive()
        : undefined;
  const submit = () => {
    if (units === null || wrong || !name) {
      refused();
      return setTried(true);
    }
    const amount = { units, instrument };
    const next: Plan = {
      id: plan?.id ?? crypto.randomUUID(),
      name,
      amount: values.direction === "in" ? amount : negate(amount),
      month: values.month,
      repeat: values.repeat,
      on: plan?.on ?? true,
    };
    savePlans(plan ? plans.map((each) => (each.id === plan.id ? next : each)) : [...plans, next]);
    succeeded();
    router.back();
  };

  // as far as a projection looks, a year behind a year's name
  const first = values.month < now ? values.month : now;
  const months = monthsBetween(first, shiftMonth(now, Math.max(...SPANS) * 12));
  const years = [...new Set(months.map((month) => month.slice(0, 4)))];
  return (
    <FormSheet
      title={plan ? m.projection_plan_edit() : m.projection_plan_new()}
      kinds={
        <Segmented
          label={m.projection_plan_direction()}
          value={values.direction}
          options={[
            { value: "out", label: m.projection_plan_out() },
            { value: "in", label: m.projection_plan_in() },
          ]}
          onChange={(direction) => change({ direction })}
        />
      }
      amount={{
        label: m.editor_amount(),
        value: values.amount,
        instrument,
        ledger,
        error: tried ? wrong : undefined,
        autoFocus: !plan,
        onChange: (amount) => change({ amount }),
      }}
      typing={typing}
      onClose={() => router.back()}
      onSave={submit}
    >
      <Group sheet>
        <InputRow
          label={m.name_label()}
          value={values.name}
          placeholder={m.projection_plan_name_hint()}
          error={tried && !name ? m.name_required() : undefined}
          onChangeText={(text) => change({ name: text })}
          onFocus={() => typing.setTyping(null)}
        />
        <MenuView
          actions={(["once", "month"] as const).map((repeat) => ({
            id: repeat,
            title: REPEATS[repeat](),
            state: repeat === values.repeat ? "on" : "off",
          }))}
          onPressAction={({ nativeEvent: { event } }) =>
            change({ repeat: event === "month" ? "month" : "once" })
          }
        >
          <FormRow label={m.plan_repeat()} value={REPEATS[values.repeat]()} />
        </MenuView>
        <MenuView
          actions={years.map((year) => ({
            title: year,
            subactions: months
              .filter((month) => month.startsWith(year))
              .map((month) => ({
                id: month,
                title: formatMonth(month, locale),
                state: month === values.month ? ("on" as const) : ("off" as const),
              })),
          }))}
          onPressAction={({ nativeEvent: { event } }) => {
            const month = monthSchema.safeParse(event).data;
            if (month) {
              change({ month });
            }
          }}
        >
          <FormRow
            label={values.repeat === "once" ? m.projection_plan_month() : m.projection_plan_from()}
            value={formatMonth(values.month, locale)}
          />
        </MenuView>
      </Group>
      {plan && (
        <View style={{ paddingHorizontal: 16 }}>
          <Button
            variant="destructive"
            icon="trash"
            onPress={() => {
              savePlans(plans.filter((each) => each.id !== plan.id));
              router.back();
            }}
          >
            {m.editor_delete()}
          </Button>
        </View>
      )}
    </FormSheet>
  );
}
