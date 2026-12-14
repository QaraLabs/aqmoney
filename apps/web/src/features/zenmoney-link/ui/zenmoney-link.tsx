import { ArrowsLeftRightIcon, WarningIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Alert, AlertAction, AlertDescription } from "#/components/ui/alert.tsx";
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
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import {
  useDisableMirror,
  useKeepToken,
  useMirror,
  useSavedSetup,
} from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { MirrorCheckbox } from "./mirror-checkbox.tsx";
import { MirrorDialog } from "./mirror-dialog.tsx";
import { SyncDialog } from "./sync-dialog.tsx";

// Settings, for an account kept on an AqMoney server: how it stays level with the ZenMoney account it was copied
// from. Also write to ZenMoney keeps the two level as the reader works; Sync with ZenMoney brings them level once, and
// is where the reader reviews a ZenMoney deletion the mirror would not apply on its own.
export function ZenMoneyLink() {
  const mirror = useMirror();
  const disable = useDisableMirror();
  const saved = useSavedSetup();
  const keep = useKeepToken();
  const [asking, setAsking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.zsync_card_title()}</CardTitle>
        <CardDescription>{m.zsync_card_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-5">
          {mirror.review && (
            <Alert>
              <WarningIcon />
              <AlertDescription>{m.mirror_review()}</AlertDescription>
              <AlertAction>
                <Button variant="secondary" size="sm" onClick={() => setSyncing(true)}>
                  {m.zsync_review()}
                </Button>
              </AlertAction>
            </Alert>
          )}
          <MirrorCheckbox
            id="mirror"
            checked={mirror.enabled}
            disabled={disable.isPending}
            onCheckedChange={(checked) => (checked ? setAsking(true) : disable.mutate())}
          />
          {/* shown while a token is saved, even with the mirror off, so it can always be deleted */}
          {(mirror.enabled || saved.data) && (
            <Field orientation="horizontal">
              <Switch
                id="keep-token"
                checked={!!saved.data}
                disabled={saved.isPending || keep.isPending}
                onCheckedChange={(checked) =>
                  keep.mutate(checked, {
                    onError: () => toast.add({ title: m.setup_failed(), type: "error" }),
                  })
                }
              />
              <FieldContent>
                <FieldLabel htmlFor="keep-token">{m.setup_keep_token()}</FieldLabel>
                <FieldDescription>{m.setup_keep_token_description()}</FieldDescription>
              </FieldContent>
            </Field>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">{m.zsync_open_description()}</p>
            <Button variant="secondary" onClick={() => setSyncing(true)}>
              <ArrowsLeftRightIcon data-icon="inline-start" />
              {m.zsync_open()}
            </Button>
          </div>
        </FieldGroup>
      </CardContent>
      <MirrorDialog open={asking} onOpenChange={setAsking} />
      <SyncDialog open={syncing} onOpenChange={setSyncing} />
    </Card>
  );
}
