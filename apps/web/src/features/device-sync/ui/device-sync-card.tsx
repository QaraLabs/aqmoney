import { IoWarning } from "react-icons/io5";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { ownServer, syncGroupsOff } from "@aqmoney/core/lib/device-preferences.ts";
import { goToServer } from "#/shared/api/aqmoney/go-to-server.ts";
import {
  parseServerAddress,
  serverAnswers,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  useBackend,
  useKeepToken,
  useMirror,
  useSavedSetup,
  useStopSync,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { SETTING_GROUPS } from "@aqmoney/core/shared/settings-sync/settings.ts";
import type { SettingGroup } from "@aqmoney/core/shared/settings-sync/settings.ts";

// Settings: what follows the reader to their other devices, and what of it. An AqMoney account syncs with its own
// server; a ZenMoney session first signs in to one, on the server's own page.
export function DeviceSyncCard() {
  const server = useSyncServer();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.setup_title()}</CardTitle>
        <CardDescription>{m.setup_description()}</CardDescription>
      </CardHeader>
      <CardContent>{server ? <Choices server={server} /> : <Connect />}</CardContent>
    </Card>
  );
}

const groupText: Record<SettingGroup, { title: () => string; description: () => string }> = {
  appearance: {
    title: m.setup_group_appearance,
    description: m.setup_group_appearance_description,
  },
  entry: { title: m.setup_group_entry, description: m.setup_group_entry_description },
  accounts: { title: m.setup_group_accounts, description: m.setup_group_accounts_description },
  layout: { title: m.setup_group_layout, description: m.setup_group_layout_description },
  labs: { title: m.settings_labs, description: m.setup_group_labs_description },
};

function Choices({ server }: { server: string }) {
  const off = useSelector(syncGroupsOff.atom);
  const zenmoney = useBackend() === "zenmoney";
  const mirror = useMirror();
  const saved = useSavedSetup();
  const keep = useKeepToken();
  const stop = useStopSync();
  // an AqMoney account has a ZenMoney token only while it also writes there; a saved one can always be deleted
  const noToken = !zenmoney && !mirror.enabled && !saved.data;
  return (
    <FieldGroup className="gap-5">
      <p className="text-muted-foreground">{m.setup_connected({ server: new URL(server).host })}</p>
      {saved.isError && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertDescription>{m.setup_failed()}</AlertDescription>
        </Alert>
      )}
      <FieldTitle>{m.setup_what()}</FieldTitle>
      {SETTING_GROUPS.map((group) => (
        <Choice
          key={group}
          id={`sync-${group}`}
          title={groupText[group].title()}
          description={groupText[group].description()}
          checked={!off.includes(group)}
          onCheckedChange={(on) =>
            syncGroupsOff.set(on ? off.filter((g) => g !== group) : [...off, group])
          }
        />
      ))}
      <Choice
        id="sync-token"
        title={m.setup_token()}
        description={noToken ? m.setup_token_needs_mirror() : m.setup_token_description()}
        checked={!!saved.data}
        disabled={noToken || !saved.isSuccess || keep.isPending}
        onCheckedChange={(on) =>
          keep.mutate(on, {
            onError: () => toast.add({ title: m.setup_failed(), type: "error" }),
          })
        }
      />
      {zenmoney && (
        <Button
          variant="ghost"
          className="self-start max-sm:w-full"
          disabled={stop.isPending}
          onClick={() => stop.mutate()}
        >
          {m.setup_disconnect()}
        </Button>
      )}
    </FieldGroup>
  );
}

function Choice({
  id,
  title,
  description,
  ...checkbox
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} {...checkbox} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{title}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
    </Field>
  );
}

function Connect() {
  const saved = useSelector(ownServer.atom);
  const [address, setAddress] = useState(saved);
  const server = parseServerAddress(address);
  const invalid = address.trim() !== "" && !server;
  const go = useMutation({
    mutationFn: async (page: "login" | "create") => {
      if (server && !(await serverAnswers(server))) {
        throw new Error("unreachable");
      }
      if (server) {
        ownServer.set(server);
      }
      await goToServer({ page, server, purpose: "sync" });
    },
  });
  const disabled = invalid || go.isPending;
  return (
    <FieldGroup className="gap-5">
      <Field data-invalid={invalid || undefined}>
        <FieldLabel htmlFor="sync-server">{m.setup_server_label()}</FieldLabel>
        <Input
          id="sync-server"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="api.aqmoney.app"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          aria-invalid={invalid || undefined}
        />
        {invalid ? (
          <FieldError>{m.connect_server_invalid()}</FieldError>
        ) : (
          <FieldDescription>{m.setup_server_help()}</FieldDescription>
        )}
      </Field>
      {go.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertDescription>
            {m.connect_server_unreachable({ origin: location.origin })}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={() => go.mutate("login")}>
          {m.setup_connect()}
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={() => go.mutate("create")}>
          {m.setup_connect_new()}
        </Button>
      </div>
    </FieldGroup>
  );
}
