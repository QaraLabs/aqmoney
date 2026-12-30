import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import type { AqMoneySignIn } from "@aqmoney/core/connect/server-link.ts";
import { importBackup, importZenMoney } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { useEnableMirror } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";

import { RestoreBackup } from "./restore-backup.tsx";
import { TokenField } from "./token-field.tsx";
import type { OpenAccount } from "./use-open-account.ts";

// A new AqMoney account, signed in: copy a ZenMoney account into it, restore a backup, or start with it empty. The
// ZenMoney token goes to the AqMoney server for the import alone, and is kept here only with Also write to ZenMoney.
// Each way the account then opens with a full sync, so the app shows what was imported.
export function ImportChoice({ signIn, connect }: { signIn: AqMoneySignIn; connect: OpenAccount }) {
  const { server } = signIn.aqmoney;
  const enableMirror = useEnableMirror();
  const importing = useMutation({
    mutationFn: (token: string) => importZenMoney(server, signIn.token, token),
  });
  const [token, setToken] = useState("");
  const [asked, setAsked] = useState(false);
  const [mirror, setMirror] = useState(false);
  const busy = importing.isPending || connect.isPending;

  const submit = async () => {
    setAsked(true);
    const zenmoney = token.trim();
    if (zenmoney === "" || busy) {
      return;
    }
    // after an import that went through, only opening the account is left to retry
    if (!importing.isSuccess) {
      await importing.mutateAsync(zenmoney);
    }
    await connect.mutateAsync(signIn);
    if (mirror) {
      // the screen is leaving: a refusal can only be a toast, and Settings still offers it
      await enableMirror.mutateAsync(zenmoney).catch((error: unknown) =>
        showToast({
          title: m.mirror_enable_failed(),
          description: mirrorErrorMessage(error),
          tone: "error",
        }),
      );
    }
  };
  const error = importing.error ?? connect.error;

  return (
    <>
      <AppText size="screen" accessibilityRole="header">
        {m.import_title()}
      </AppText>
      <View style={{ gap: 6 }}>
        <AppText size="section" accessibilityRole="header">
          {m.import_heading()}
        </AppText>
        <AppText size="label" tone="muted">
          {m.import_description({ server: new URL(server).host })}
        </AppText>
      </View>
      <TokenField
        value={token}
        onChange={setToken}
        disabled={busy}
        missing={asked}
        // the failure shows below
        onSubmit={() => void submit().catch(() => {})}
      />
      <SwitchRow
        flush
        label={m.mirror_label()}
        detail={m.mirror_description()}
        value={mirror}
        disabled={busy}
        onChange={setMirror}
      />
      {error && (
        <Notice title={importing.error ? m.import_failed() : m.connect_failed()}>
          {aqmoneyErrorMessage(error)}
        </Notice>
      )}
      <Button
        busy={importing.isPending}
        disabled={busy}
        onPress={() => void submit().catch(() => {})}
      >
        {importing.isPending ? m.import_submitting() : m.import_submit()}
      </Button>
      <View style={{ gap: 12, paddingTop: 12 }}>
        <AppText size="section" accessibilityRole="header">
          {m.restore_heading()}
        </AppText>
        <RestoreBackup
          disabled={busy}
          restore={async (file) => {
            await importBackup(server, file, { accessToken: signIn.token });
          }}
          onRestored={() => connect.mutate(signIn)}
        />
      </View>
      <Button
        variant="quiet"
        busy={connect.isPending}
        disabled={busy}
        onPress={() => connect.mutate(signIn)}
      >
        {connect.isPending ? m.connect_submitting() : m.import_scratch()}
      </Button>
    </>
  );
}
