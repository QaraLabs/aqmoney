import { useState } from "react";

import { QrReader } from "#/components/qr-reader.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { parseReceipt } from "@aqmoney/core/transaction-editor/receipt.ts";
import type { Receipt } from "@aqmoney/core/transaction-editor/receipt.ts";

// Reads a fiscal receipt's QR code from the camera, from a photo, or as pasted text.
export function ReceiptScanner({
  open,
  onOpenChange,
  onScan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (receipt: Receipt) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.receipt_scan_title()}</DialogTitle>
          <DialogDescription>{m.receipt_scan_description()}</DialogDescription>
        </DialogHeader>
        {/* mounted only while open, so the camera is on only then */}
        {open && <Scanner onScan={onScan} />}
      </DialogContent>
    </Dialog>
  );
}

function Scanner({ onScan }: { onScan: (receipt: Receipt) => void }) {
  const [text, setText] = useState("");
  const [refused, setRefused] = useState(false);

  const accept = (code: string): boolean => {
    const receipt = parseReceipt(code);
    if (receipt) {
      onScan(receipt);
    }
    return receipt !== null;
  };

  return (
    <div className="flex flex-col gap-4">
      <QrReader onCode={accept} wrong={m.receipt_not_receipt()} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setRefused(!accept(text));
        }}
      >
        <Field data-invalid={refused ? true : undefined}>
          <FieldLabel htmlFor="receipt-code">{m.receipt_code_label()}</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id="receipt-code"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://consumer.wofd.kz/?i=…"
              value={text}
              aria-invalid={refused ? true : undefined}
              onChange={(event) => {
                setText(event.target.value);
                setRefused(false);
              }}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton type="submit" disabled={text.trim() === ""}>
                {m.receipt_attach()}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {refused && <FieldError>{m.receipt_not_receipt()}</FieldError>}
        </Field>
      </form>
    </div>
  );
}
