import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { View } from "react-native";

import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { ownServer } from "@aqmoney/core/lib/device-preferences.ts";
import {
  AQMONEY_SERVER,
  parseServerAddress,
  reachServer,
  UnreachableServerError,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  useMakeAccount,
  useOpenAccount,
  useReopenSession,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused } from "#/lib/haptics.ts";

import { AccountKeyField } from "./account-key-field.tsx";

export type AccountStep =
  | { kind: "keep"; made: NewKey }
  | { kind: "start" | "join"; signIn: Required<SignIn> }
  | { kind: "choose"; signIn: Required<SignIn>; zenmoneyToken: string }
  | { kind: "move"; server: string };

type Action = "sign-in" | "create" | "move";

export function serverErrorMessage(error: unknown): string {
  if (error instanceof UnreachableServerError) {
    return m.aqmoney_error_network();
  }
  return aqmoneyErrorMessage(error);
}

/**
 * The sign-in to an AqMoney account, on our server or (`own`) on one the reader names: its key, which is all there is
 * to it. Or a new account, or one from before accounts had keys.
 */
export function AccountSignIn({
  own,
  address: known,
  again,
  onStep,
  onOpened,
}: {
  own: boolean;
  /** The open account's own server, when it is not ours. */
  address: string | null;
  /** Signing in again to an account that is already here, so none is created. */
  again: boolean;
  onStep: (step: AccountStep) => void;
  onOpened: () => void;
}) {
  const saved = useSelector(ownServer.atom);
  const open = useOpenAccount();
  const make = useMakeAccount();
  const reopen = useReopenSession();
  const [serverText, setServerText] = useState(own ? (known ?? saved) : AQMONEY_SERVER);
  const [key, setKey] = useState("");
  const [askedServer, setAskedServer] = useState(false);
  const [askedKey, setAskedKey] = useState(false);

  const go = useMutation({
    mutationFn: async ({
      action,
      rawKey,
      server,
    }: {
      action: Action;
      rawKey: string;
      server: string;
    }) => {
      if (action === "move") {
        await reachServer(server);
        onStep({ kind: "move", server });
        return;
      }
      if (action === "create") {
        await reachServer(server);
        const made = await make.mutateAsync(server);
        onStep({ kind: "keep", made });
        return;
      }
      const signIn = readSignIn(rawKey, server);
      if (!signIn) {
        return;
      }
      await reachServer(signIn.server);
      let opened;
      try {
        opened = await open.mutateAsync(signIn);
      } catch (error) {
        if (again) {
          await reopen();
        }
        throw error;
      }
      if (opened.next === "choose") {
        onStep({ kind: "choose", signIn, zenmoneyToken: opened.zenmoneyToken });
        return;
      }
      if (opened.next !== "nothing") {
        onStep({ kind: opened.next, signIn });
        return;
      }
      if (opened.mirrorOff) {
        showToast({ title: m.setup_mirror_failed(), tone: "error" });
      }
      onOpened();
    },
  });

  const parsedServer = own ? parseServerAddress(serverText) : AQMONEY_SERVER;
  const keyHasAddress = key.includes("@");
  const serverInvalid = askedServer && own && !parsedServer;
  const keyInvalid = askedKey && !readSignIn(key, parsedServer ?? AQMONEY_SERVER);

  const submitSignIn = (overrideKey?: string) => {
    const rawKey = overrideKey ?? key;
    setAskedKey(true);
    if (own && !rawKey.includes("@")) {
      setAskedServer(true);
      if (!parsedServer) {
        refused();
        return;
      }
    }
    const server = parsedServer ?? AQMONEY_SERVER;
    if (!readSignIn(rawKey, server)) {
      refused();
      return;
    }
    if (!go.isPending) {
      go.mutate({ action: "sign-in", rawKey, server });
    }
  };

  const start = (action: "create" | "move") => {
    setAskedServer(true);
    if (!parsedServer) {
      refused();
      return;
    }
    if (!go.isPending) {
      go.mutate({ action, rawKey: "", server: parsedServer });
    }
  };

  const busy = (action: Action) => go.isPending && go.variables.action === action;

  return (
    <>
      <AppText tone="muted">{own ? m.connect_server_lead() : m.connect_aqmoney_lead()}</AppText>
      {own && (
        <Field
          label={m.connect_server_label()}
          placeholder="money.example.com"
          keyboardType="url"
          textContentType="URL"
          value={serverText}
          onChangeText={(next) => {
            setServerText(next);
            if (go.error) {
              go.reset();
            }
          }}
          editable={!go.isPending}
          error={serverInvalid && !keyHasAddress ? m.connect_server_invalid() : undefined}
          returnKeyType="next"
        >
          <AppText size="label" tone="muted">
            {m.connect_server_help()}
          </AppText>
        </Field>
      )}
      <AccountKeyField
        value={key}
        onChange={(next) => {
          setKey(next);
          if (go.error) {
            go.reset();
          }
        }}
        disabled={go.isPending}
        error={keyInvalid ? m.account_key_invalid() : undefined}
        autoFocus={!own}
        onSubmit={() => submitSignIn()}
        onScanned={(scanned) => submitSignIn(scanned)}
      />
      {go.error && (
        <Notice title={go.variables?.action === "create" ? m.create_failed() : m.connect_failed()}>
          {serverErrorMessage(go.error)}
        </Notice>
      )}
      <View style={{ gap: 10 }}>
        <Button busy={busy("sign-in")} disabled={go.isPending} onPress={() => submitSignIn()}>
          {busy("sign-in") ? m.connect_submitting() : m.connect_submit()}
        </Button>
        {!again && (
          <>
            <Button
              variant="secondary"
              busy={busy("create")}
              disabled={go.isPending}
              onPress={() => start("create")}
            >
              {m.connect_create_account()}
            </Button>
            <Button
              small
              variant="quiet"
              busy={busy("move")}
              disabled={go.isPending}
              onPress={() => start("move")}
            >
              {m.move_link()}
            </Button>
          </>
        )}
      </View>
    </>
  );
}
