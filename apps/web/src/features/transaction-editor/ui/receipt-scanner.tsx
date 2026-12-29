import { IoImage } from "react-icons/io5";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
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

// Reads a fiscal receipt's QR code from the camera, from a photo, or as pasted text. Decoding is
// jsQR in the page: Safari has no BarcodeDetector, and nothing leaves the browser.

type Problem = "camera" | "not-found" | "not-receipt";

const problemText: Record<Problem, () => string> = {
  camera: m.receipt_camera_denied,
  "not-found": m.receipt_not_found,
  "not-receipt": m.receipt_not_receipt,
};

async function decode(image: CanvasImageSource, width: number, height: number) {
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return jsQR(data, width, height)?.data ?? null;
}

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
  const video = useRef<HTMLVideoElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<Problem | null>(
    // no camera API at all (an insecure origin, an old browser): the photo and the code remain
    () => ("mediaDevices" in navigator ? null : "camera"),
  );
  const [text, setText] = useState("");

  const accept = (code: string): boolean => {
    const receipt = parseReceipt(code);
    if (receipt) {
      onScan(receipt);
    }
    return receipt !== null;
  };
  const scanned = useEffectEvent(accept);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let frame = 0;
    let stopped = false;
    const tick = async () => {
      const element = video.current;
      if (stopped || !element) {
        return;
      }
      if (element.readyState >= element.HAVE_ENOUGH_DATA && element.videoWidth > 0) {
        // a smaller frame decodes fast enough to run every animation frame
        const scale = Math.min(1, 640 / element.videoWidth);
        const code = await decode(
          element,
          Math.round(element.videoWidth * scale),
          Math.round(element.videoHeight * scale),
        );
        if (stopped) {
          return;
        }
        if (code !== null) {
          if (scanned(code)) {
            return;
          }
          setProblem("not-receipt");
        }
      }
      frame = requestAnimationFrame(() => void tick());
    };
    if ("mediaDevices" in navigator) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: "environment" }, audio: false })
        .then((media) => {
          stream = media;
          if (stopped) {
            return media.getTracks().forEach((track) => track.stop());
          }
          if (video.current) {
            video.current.srcObject = media;
            void video.current.play();
          }
          frame = requestAnimationFrame(() => void tick());
        })
        .catch(() => setProblem("camera"));
    }
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
    // the camera starts once per open scanner
  }, []);

  const readPhoto = async (file: File) => {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const code = await decode(
      bitmap,
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
    );
    bitmap.close();
    if (code === null) {
      setProblem("not-found");
    } else if (!accept(code)) {
      setProblem("not-receipt");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {problem !== "camera" && (
        // the camera's own picture; it has no controls to label
        <video
          ref={video}
          muted
          playsInline
          aria-hidden
          className="aspect-square w-full rounded-2xl bg-muted object-cover"
        />
      )}
      {problem && !(problem === "not-receipt" && text !== "") && (
        <p className="type-label text-destructive">{problemText[problem]()}</p>
      )}
      <Button type="button" variant="secondary" onClick={() => photo.current?.click()}>
        <IoImage data-icon="inline-start" />
        {m.receipt_photo()}
      </Button>
      {/* the picker behind the button above; not a visible control */}
      <input
        ref={photo}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            void readPhoto(file).catch(() => setProblem("not-found"));
          }
        }}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!accept(text)) {
            setProblem("not-receipt");
          }
        }}
      >
        <Field>
          <FieldLabel htmlFor="receipt-code">{m.receipt_code_label()}</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id="receipt-code"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://consumer.wofd.kz/?i=…"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton type="submit" disabled={text.trim() === ""}>
                {m.receipt_attach()}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {problem === "not-receipt" && text !== "" && (
            <FieldError>{m.receipt_not_receipt()}</FieldError>
          )}
        </Field>
      </form>
    </div>
  );
}
