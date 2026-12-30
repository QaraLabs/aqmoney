import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { useEnableMirror } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";
import { TokenForm } from "./token-form.tsx";

// Asks for the ZenMoney token that "Also write to ZenMoney" keeps in this browser. One ZenMoney request proves it
// before anything is kept.
export function MirrorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const enable = useEnableMirror();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.mirror_label()}</DialogTitle>
          <DialogDescription>{m.mirror_dialog_description()}</DialogDescription>
        </DialogHeader>
        <TokenForm
          submit={m.mirror_enable()}
          submitting={m.mirror_enabling()}
          pending={enable.isPending}
          failure={
            enable.error
              ? { title: m.mirror_enable_failed(), message: mirrorErrorMessage(enable.error) }
              : undefined
          }
          onSubmit={(token) => enable.mutate(token, { onSuccess: () => onOpenChange(false) })}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
