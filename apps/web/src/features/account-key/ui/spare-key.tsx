import { createAtom, useSelector } from "@tanstack/react-store";

import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { useAccountKey } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { KeyView } from "./key-view.tsx";

const offered = createAtom(false);

/** For an account with a new key: the app offers to keep it, over whatever page it opened on. */
export const offerSpareKey = (): void => offered.set(true);

/** The key of an account that has just got it, for when the way in that the reader uses is gone. */
export function SpareKey() {
  const open = useSelector(offered);
  const close = () => offered.set(false);
  return (
    <Dialog open={open} onOpenChange={(next) => offered.set(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.spare_title()}</DialogTitle>
          <DialogDescription>{m.spare_description()}</DialogDescription>
        </DialogHeader>
        <Key onSaved={close} />
        <Button variant="quiet" className="self-center" onClick={close}>
          {m.spare_later()}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function Key({ onSaved }: { onSaved: () => void }) {
  const { data } = useAccountKey();
  return data ? <KeyView text={data} onSaved={onSaved} /> : null;
}
