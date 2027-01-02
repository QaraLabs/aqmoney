import { toQR } from "toqr";

/** The empty border a camera needs round a code. */
const QUIET = 4;

/** `text` as a QR code: the path of its dark squares in a square `size` units wide, for an SVG of each platform. */
export function qrCode(text: string) {
  const modules = toQR(text);
  const side = Math.sqrt(modules.length);
  let path = "";
  for (const [at, dark] of modules.entries()) {
    if (dark) {
      path += `M${(at % side) + QUIET} ${Math.floor(at / side) + QUIET}h1v1h-1z`;
    }
  }
  return { size: side + 2 * QUIET, path };
}
