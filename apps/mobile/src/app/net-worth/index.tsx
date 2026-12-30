import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useState } from "react";

import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { groupTitle } from "#/components/account-groups.tsx";
import { Amount, whole } from "#/components/amount.tsx";
import { Sparkline } from "#/components/chart.tsx";
import { Chevron, PressRow } from "#/components/row.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { groupsIn, Worth, worthOf } from "#/components/worth.tsx";
import type { Range, ScreenProps } from "#/lib/data.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Everything owned less everything owed, and what it is made of. */
export default function NetWorthScreen() {
  useLocale();
  const [range, setRange] = useState<Range>("year");
  return (
    <StackScreen title={m.nav_networth()}>
      <WithLedger>
        {(props) => (
          <TabPage>
            <Worth {...props} range={range} onRange={setRange}>
              {(days) => <Parts days={days} {...props} />}
            </Worth>
          </TabPage>
        )}
      </WithLedger>
    </StackScreen>
  );
}

type PartProps = ScreenProps & { days: ReadonlyArray<NetWorthDay> };

/** A row for each kind of account; a tap opens it. */
function Parts({ days, ledger }: PartProps) {
  const router = useRouter();
  const concealed = useSelector(hiddenGroups.atom);
  const last = days.at(-1);
  return (
    last && (
      <>
        {groupsIn(days).map((group) => {
          const hidden = concealed.includes(group);
          return (
            <PressRow
              key={group}
              onPress={() => router.push({ pathname: "/net-worth/[group]", params: { group } })}
              style={{ minHeight: 52 }}
            >
              <AppText numberOfLines={1} style={{ flex: 1 }}>
                {groupTitle[group]()}
              </AppText>
              {!hidden && (
                <Sparkline values={days.map((day) => fromUnits(worthOf(day, group).units))} />
              )}
              <Amount
                value={whole(worthOf(last, group))}
                currency={ledger.currencyOf(ledger.currency)}
                hidden={hidden}
                style={{ minWidth: 112, maxWidth: "45%", textAlign: "right" }}
              />
              <Chevron />
            </PressRow>
          );
        })}
      </>
    )
  );
}
