import { WarningIcon } from "@phosphor-icons/react";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { ownServer } from "#/lib/device-preferences.ts";
import { goToServer } from "#/shared/api/aqmoney/go-to-server.ts";
import type { SignInPurpose } from "#/shared/api/aqmoney/oauth.ts";
import { parseServerAddress, serverAnswers } from "#/shared/api/aqmoney/server-address.ts";
import { m } from "#/shared/i18n/messages.js";

// Settings, for data kept in ZenMoney: keep the token on an AqMoney server, encrypted, so another device signs in
// there instead of pasting it. Each action signs in on the server's own page and keeps no AqMoney session here.
export function SavedSetupCard() {
  const saved = useSelector(ownServer.atom);
  const [address, setAddress] = useState(saved);
  const server = parseServerAddress(address);
  const invalid = address.trim() !== "" && !server;
  const go = useMutation({
    mutationFn: async (to: { page: "login" | "create"; purpose: SignInPurpose }) => {
      if (server && !(await serverAnswers(server))) throw new Error("unreachable");
      if (server) ownServer.set(server);
      await goToServer({ ...to, server });
    },
  });
  const disabled = invalid || go.isPending;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.setup_title()}</CardTitle>
        <CardDescription>{m.setup_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-5">
          <Field data-invalid={invalid || undefined}>
            <FieldLabel htmlFor="setup-server">{m.setup_server_label()}</FieldLabel>
            <Input
              id="setup-server"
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
              <WarningIcon />
              <AlertDescription>
                {m.connect_server_unreachable({ origin: location.origin })}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={disabled}
              onClick={() => go.mutate({ page: "login", purpose: "save" })}
            >
              {m.setup_save()}
            </Button>
            <Button
              variant="secondary"
              disabled={disabled}
              onClick={() => go.mutate({ page: "create", purpose: "save" })}
            >
              {m.setup_save_new()}
            </Button>
            <Button
              variant="ghost"
              disabled={disabled}
              onClick={() => go.mutate({ page: "login", purpose: "forget" })}
            >
              {m.setup_forget()}
            </Button>
          </div>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
