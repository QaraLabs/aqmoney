import { useSelector } from "@tanstack/react-store";
import { ScrollView } from "react-native";

import { includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Group } from "#/components/group.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SwitchRow } from "#/components/setting-row.tsx";
import { useLocale } from "#/lib/use-locale.ts";

/** What the reports and the budget count. */
export default function Reports() {
  useLocale();
  const withRepayments = useSelector(includeCreditPayments.atom);
  return (
    <StackScreen title={m.settings_layout_reports()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 12 }}
      >
        <Group note={m.settings_layout_repayments_description()}>
          <SwitchRow
            label={m.overview_include_credit_payments()}
            value={withRepayments}
            onChange={includeCreditPayments.set}
          />
        </Group>
      </ScrollView>
    </StackScreen>
  );
}
