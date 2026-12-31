import { useLocalSearchParams } from "expo-router";

import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { whole } from "#/components/amount.tsx";
import { UnplannedRows } from "#/components/budget-rows.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { Headline } from "#/components/summary.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { bySide, useBudget, usePace } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** What one side of a month took or brought outside its limits, opened from its row in Budget. */
export default function UnplannedScreen() {
  useLocale();
  const params = useLocalSearchParams<{ month?: string; kind?: string }>();
  const month = monthSchema.safeParse(params.month).data;
  return (
    <StackScreen title={m.budget_unplanned()}>
      <WithLedger>
        {(props) => (
          <Unplanned
            {...props}
            month={month}
            kind={params.kind === "income" ? "income" : "expense"}
          />
        )}
      </WithLedger>
    </StackScreen>
  );
}

function Unplanned({
  month: asked,
  kind,
  ...props
}: ScreenProps & { month: Month | undefined; kind: BreakdownKind }) {
  const { ledger } = props;
  const locale = useLocale();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const month = asked ?? now;
  const pace = usePace(ledger, month);
  const view = useBudget(props, month, kind);
  if (!view) {
    return null;
  }
  const { unplanned } = bySide(view);
  return (
    <TabPage>
      <Headline
        label={formatMonth(month, locale)}
        value={whole(unplanned.actual)}
        ledger={ledger}
      />
      <UnplannedRows
        unplanned={unplanned}
        side={{ kind, month, ledger, pace, canFinish: month <= now }}
      />
    </TabPage>
  );
}
