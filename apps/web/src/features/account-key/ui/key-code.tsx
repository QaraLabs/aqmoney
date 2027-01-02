import { qrCode } from "@aqmoney/core/lib/qr.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Black on white in the dark too: a camera reads it only so. */
export default function KeyCode({ text }: { text: string }) {
  const { path, size } = qrCode(text);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={m.account_key_qr()}
      shapeRendering="crispEdges"
      className="w-full max-w-56 self-center rounded-xl bg-white fill-black"
    >
      <path d={path} />
    </svg>
  );
}
