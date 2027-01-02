import { IoImage } from "react-icons/io5";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Reads a QR code from the camera or from a photo. Decoding is jsQR in the page: Safari has no BarcodeDetector, and
// nothing leaves the browser.

type Problem = "camera" | "not-found" | "wrong";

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

/** Mount it only while it is in use: the camera is on for as long. `onCode` says whether the code was the right kind. */
export function QrReader({
  onCode,
  wrong,
}: {
  onCode: (code: string) => boolean;
  /** What to say of a code of another kind. */
  wrong: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<Problem | null>(
    // no camera API at all (an insecure origin, an old browser): the photo remains
    () => ("mediaDevices" in navigator ? null : "camera"),
  );
  const scanned = useEffectEvent(onCode);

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
          setProblem("wrong");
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
    // the camera starts once per open reader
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
    } else if (!onCode(code)) {
      setProblem("wrong");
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
      {problem && (
        <p role="alert" className="type-label text-destructive">
          {problem === "camera"
            ? m.receipt_camera_denied()
            : problem === "not-found"
              ? m.receipt_not_found()
              : wrong}
        </p>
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
    </div>
  );
}
