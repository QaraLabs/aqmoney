import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ZenMoneySyncReport } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import {
  useDisableMirror,
  useEnableMirror,
  useMirror,
  useSyncWithZenMoney,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { breakdown } from "@aqmoney/core/zenmoney-link/breakdown.ts";
import {
  mirrorErrorMessage,
  zenmoneySyncErrorMessage,
} from "@aqmoney/core/zenmoney-link/error-message.ts";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { Group } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { TokenField } from "#/connect/token-field.tsx";
import { useLocale } from "#/lib/use-locale.ts";
import { useTheme } from "#/lib/theme.ts";

// For an account kept on an AqMoney server: how it stays level with the ZenMoney account it was copied from. Also
// write to ZenMoney keeps the two level as the reader works; Sync with ZenMoney brings them level once, and is where
// a deletion made in ZenMoney is reviewed.
export default function ZenMoneyLink() {
  useLocale();
  const insets = useSafeAreaInsets();
  const mirror = useMirror();
  const disable = useDisableMirror();
  const enable = useEnableMirror();
  const [sheet, setSheet] = useState<"mirror" | "sync" | null>(null);
  const close = () => {
    enable.reset();
    setSheet(null);
  };
  return (
    <StackScreen title={m.zsync_card_title()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        {mirror.review && (
          <View style={{ paddingHorizontal: GUTTER }}>
            <Notice
              tone="caution"
              action={
                <Button small variant="quiet" onPress={() => setSheet("sync")}>
                  {m.zsync_review()}
                </Button>
              }
            >
              {m.mirror_review()}
            </Notice>
          </View>
        )}
        <Group>
          <SwitchRow
            label={m.mirror_label()}
            detail={m.mirror_description()}
            value={mirror.enabled}
            disabled={disable.isPending}
            onChange={(on) => (on ? setSheet("mirror") : disable.mutate())}
          />
        </Group>
        <Group note={m.zsync_open_description()} inset={SETTING_INSET}>
          <SettingRow
            icon="swap-horizontal"
            label={m.zsync_open()}
            onPress={() => setSheet("sync")}
          />
        </Group>
      </ScrollView>
      <PickerSheet open={sheet === "mirror"} title={m.mirror_label()} onClose={close}>
        <TokenForm
          lead={m.mirror_dialog_description()}
          submit={m.mirror_enable()}
          submitting={m.mirror_enabling()}
          pending={enable.isPending}
          failure={
            enable.error
              ? { title: m.mirror_enable_failed(), message: mirrorErrorMessage(enable.error) }
              : undefined
          }
          onSubmit={(token) => enable.mutate(token, { onSuccess: close })}
        />
      </PickerSheet>
      <PickerSheet open={sheet === "sync"} title={m.zsync_title()} onClose={close}>
        {sheet === "sync" && <SyncSteps onClose={close} />}
      </PickerSheet>
    </StackScreen>
  );
}

interface Failure {
  title: string;
  message: string;
}

const sheetBody = { gap: 16, paddingHorizontal: GUTTER, paddingTop: 4, paddingBottom: 40 } as const;

function TokenForm({
  lead,
  submit,
  submitting,
  pending,
  failure,
  onSubmit,
}: {
  lead: string;
  submit: string;
  submitting: string;
  pending: boolean;
  failure: Failure | undefined;
  onSubmit: (token: string) => void;
}) {
  const [token, setToken] = useState("");
  const [asked, setAsked] = useState(false);
  const go = () => {
    setAsked(true);
    if (token.trim() !== "" && !pending) {
      onSubmit(token.trim());
    }
  };
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={sheetBody}
    >
      <AppText tone="muted">{lead}</AppText>
      <TokenField
        value={token}
        onChange={setToken}
        disabled={pending}
        missing={asked}
        onSubmit={go}
      />
      {failure && <Notice title={failure.title}>{failure.message}</Notice>}
      <Button busy={pending} onPress={go}>
        {pending ? submitting : submit}
      </Button>
    </ScrollView>
  );
}

type Step =
  | { kind: "token" }
  | { kind: "review"; report: ZenMoneySyncReport; token: string | undefined }
  | { kind: "done"; report: ZenMoneySyncReport };

// It writes into the reader's real ZenMoney account, so it always goes through a dry run: the server says what it
// would do, and only Confirm does it. A token typed here is held by this sheet alone and goes with it; with "Also
// write to ZenMoney" on, the stored one is used.
function SyncSteps({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const stored = useMirror().enabled;
  const sync = useSyncWithZenMoney();
  const [step, setStep] = useState<Step>({ kind: "token" });
  const failure = sync.error
    ? { title: m.zsync_failed(), message: zenmoneySyncErrorMessage(sync.error, stored) }
    : undefined;
  const compare = (token: string | undefined) =>
    sync.mutate(
      { dryRun: true, ...(token && { token }) },
      { onSuccess: (report) => setStep({ kind: "review", report, token }) },
    );

  if (step.kind === "token") {
    return stored ? (
      <View style={sheetBody}>
        {failure && <Notice title={failure.title}>{failure.message}</Notice>}
        <Button busy={sync.isPending} onPress={() => compare(undefined)}>
          {sync.isPending ? m.zsync_checking() : m.zsync_check()}
        </Button>
      </View>
    ) : (
      <TokenForm
        lead={m.zsync_token_description()}
        submit={m.zsync_check()}
        submitting={m.zsync_checking()}
        pending={sync.isPending}
        failure={failure}
        onSubmit={compare}
      />
    );
  }
  const { rows, sent, received, skipped, inStep } = breakdown(step.report);
  if (step.kind === "done") {
    return (
      <View style={sheetBody}>
        <AppText>{m.zsync_done({ sent, received })}</AppText>
        <Button onPress={onClose}>{m.close()}</Button>
      </View>
    );
  }
  const { token } = step;
  const line = {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: theme.outline,
  } as const;
  const column = { width: 88, textAlign: "right" } as const;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={sheetBody}>
      <AppText tone="muted">
        {inStep ? m.zsync_in_step() : m.zsync_summary({ sent, received, skipped })}
      </AppText>
      {!inStep && (
        <View>
          <View style={line}>
            <View style={{ flex: 1 }} />
            <AppText size="label" tone="muted" style={column}>
              {m.zsync_col_send()}
            </AppText>
            <AppText size="label" tone="muted" style={column}>
              {m.zsync_col_receive()}
            </AppText>
          </View>
          {rows.map((row) => (
            <View
              key={row.label}
              accessible
              accessibilityLabel={`${row.label}. ${m.zsync_col_send()}: ${row.toZenMoney}. ${m.zsync_col_receive()}: ${row.fromZenMoney}`}
              style={line}
            >
              <AppText style={{ flex: 1 }}>{row.label}</AppText>
              <AppText style={column}>{row.toZenMoney}</AppText>
              <AppText style={column}>{row.fromZenMoney}</AppText>
            </View>
          ))}
        </View>
      )}
      {skipped > 0 && (
        <AppText size="label" tone="muted">
          {m.zsync_skipped_note()}
        </AppText>
      )}
      {failure && <Notice title={failure.title}>{failure.message}</Notice>}
      {inStep ? (
        <Button onPress={onClose}>{m.close()}</Button>
      ) : (
        <>
          <AppText size="label" tone="muted">
            {m.zsync_confirm_note()}
          </AppText>
          <Button
            busy={sync.isPending}
            onPress={() =>
              sync.mutate(
                { dryRun: false, ...(token && { token }) },
                { onSuccess: (report) => setStep({ kind: "done", report }) },
              )
            }
          >
            {sync.isPending ? m.zsync_running() : m.zsync_confirm()}
          </Button>
        </>
      )}
      {sync.isPending && <ActivityIndicator color={theme.muted} />}
    </ScrollView>
  );
}
