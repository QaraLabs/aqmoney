import { IoWarning } from "react-icons/io5";
import { SwapIcon } from "#/components/icons.tsx";
import { useState } from "react";

import { Alert, AlertAction, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useDisableMirror, useMirror } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { MirrorCheckbox } from "./mirror-checkbox.tsx";
import { MirrorDialog } from "./mirror-dialog.tsx";
import { SyncDialog } from "./sync-dialog.tsx";

// Settings, for an account kept on an AqMoney server: how it stays level with the ZenMoney account it was copied
// from. Also write to ZenMoney keeps the two level as the reader works; Sync with ZenMoney brings them level once, and
// is where the reader reviews a ZenMoney deletion the mirror would not apply on its own.
export function ZenMoneyLink() {
  const mirror = useMirror();
  const disable = useDisableMirror();
  const [asking, setAsking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.zsync_card_title()}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-5">
          {mirror.review && (
            <Alert>
              <IoWarning />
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">{m.zsync_open_description()}</p>
            <Button variant="secondary" onClick={() => setSyncing(true)}>
              <SwapIcon data-icon="inline-start" />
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
