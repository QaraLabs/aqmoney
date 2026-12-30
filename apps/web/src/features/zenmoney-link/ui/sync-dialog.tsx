import { IoWarning } from "react-icons/io5";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import type { ZenMoneySyncReport } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { useMirror, useSyncWithZenMoney } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { breakdown } from "@aqmoney/core/zenmoney-link/breakdown.ts";
import { zenmoneySyncErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";
import { TokenForm } from "./token-form.tsx";

// Sync with ZenMoney always goes through a dry run: it writes into the reader's real ZenMoney account. The reader
// gives the ZenMoney token (it is held by this dialog alone and goes with it; with "Also write to ZenMoney" on, the
// stored one is used and nothing is asked), the server says what it would do, and only Confirm does it.
export function SyncDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <SyncSteps onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type Step =
  | { kind: "token" }
  | { kind: "review"; report: ZenMoneySyncReport; token: string | undefined }
  | { kind: "done"; report: ZenMoneySyncReport };

function SyncSteps({ onClose }: { onClose: () => void }) {
  const stored = useMirror().enabled;
  const sync = useSyncWithZenMoney();
  const [step, setStep] = useState<Step>({ kind: "token" });

  const compare = (token: string | undefined) =>
    sync.mutate(
      { dryRun: true, token },
      { onSuccess: (report) => setStep({ kind: "review", report, token }) },
    );
  // the stored token is used at once; the dialog opens already comparing
  const started = useRef(false);
  const start = useEffectEvent(() => {
    if (!started.current) {
      started.current = true;
      compare(undefined);
    }
  });
  useEffect(() => {
    if (stored) {
      start();
    }
  }, [stored]);

  const failure = sync.error
    ? { title: m.zsync_failed(), message: zenmoneySyncErrorMessage(sync.error, stored) }
    : undefined;

  if (step.kind === "token") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{m.zsync_title()}</DialogTitle>
          <DialogDescription>
            {stored ? m.zsync_checking() : m.zsync_token_description()}
          </DialogDescription>
        </DialogHeader>
        {stored ? (
          <>
            {failure ? (
              <Alert variant="destructive" role="alert">
                <IoWarning />
                <AlertTitle>{failure.title}</AlertTitle>
                <AlertDescription>{failure.message}</AlertDescription>
              </Alert>
            ) : (
              <Spinner className="justify-self-center" />
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={onClose}>
                {m.close()}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <TokenForm
            submit={m.zsync_check()}
            submitting={m.zsync_checking()}
            pending={sync.isPending}
            failure={failure}
            onSubmit={compare}
            onCancel={onClose}
          />
        )}
      </>
    );
  }

  if (step.kind === "done") {
    const { sent, received } = breakdown(step.report);
    return (
      <>
        <DialogHeader>
          <DialogTitle>{m.zsync_title()}</DialogTitle>
          <DialogDescription>{m.zsync_done({ sent, received })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose}>{m.close()}</Button>
        </DialogFooter>
      </>
    );
  }

  const { rows, sent, received, skipped, inStep } = breakdown(step.report);
  const { token } = step;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{m.zsync_title()}</DialogTitle>
        <DialogDescription>
          {inStep ? m.zsync_in_step() : m.zsync_summary({ sent, received, skipped })}
        </DialogDescription>
      </DialogHeader>
      {!inStep && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead className="text-right">{m.zsync_col_send()}</TableHead>
                <TableHead className="text-right">{m.zsync_col_receive()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label}>
                  <TableCell>{row.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.toZenMoney}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.fromZenMoney}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-muted-foreground">{m.zsync_confirm_note()}</p>
        </>
      )}
      {skipped > 0 && <p className="text-muted-foreground">{m.zsync_skipped_note()}</p>}
      {failure && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription>{failure.message}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {inStep ? m.close() : m.cancel()}
        </Button>
        {!inStep && (
          <Button
            disabled={sync.isPending}
            onClick={() =>
              sync.mutate(
                { dryRun: false, token },
                { onSuccess: (done) => setStep({ kind: "done", report: done }) },
              )
            }
          >
            {sync.isPending && <Spinner data-icon="inline-start" />}
            {sync.isPending ? m.zsync_running() : m.zsync_confirm()}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
