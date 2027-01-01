import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";

import { groupTitle } from "#/components/account-groups.tsx";
import { Gone } from "#/components/gone.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { Worth } from "#/components/worth.tsx";
import type { Range } from "@aqmoney/core/insights/use-insights.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** One kind of account: how it went, and the accounts in it. */
export default function GroupScreen() {
  useLocale();
  const params = useLocalSearchParams<{ group: string }>();
  const group = ACCOUNT_GROUPS.find((each) => each === params.group);
  const [range, setRange] = useState<Range>("quarter");
  return (
    <StackScreen title={group ? groupTitle[group]() : ""}>
      <WithLedger>
        {(props) =>
          group ? (
            <TabPage>
              <Worth {...props} group={group} range={range} onRange={setRange} />
            </TabPage>
          ) : (
            <Gone />
          )
        }
      </WithLedger>
    </StackScreen>
  );
}
