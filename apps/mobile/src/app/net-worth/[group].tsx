import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";

import { AccountGroups, groupTitle } from "#/components/account-groups.tsx";
import { Gone } from "#/components/gone.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { Worth } from "#/components/worth.tsx";
import type { Range, ScreenProps } from "#/lib/data.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** One kind of account: how it went, and the accounts in it. */
export default function GroupScreen() {
  useLocale();
  const params = useLocalSearchParams<{ group: string }>();
  const group = ACCOUNT_GROUPS.find((each) => each === params.group);
  return (
    <StackScreen title={group ? groupTitle[group]() : ""}>
      <WithLedger>{(props) => (group ? <Group {...props} group={group} /> : <Gone />)}</WithLedger>
    </StackScreen>
  );
}

function Group({ group, ...props }: ScreenProps & { group: AccountGroup }) {
  const panel = useAccountsPanel(props.ledger);
  const [range, setRange] = useState<Range>("year");
  return (
    <TabPage>
      <Worth {...props} group={group} range={range} onRange={setRange}>
        {() => <AccountGroups panel={panel} ledger={props.ledger} only={group} />}
      </Worth>
    </TabPage>
  );
}
