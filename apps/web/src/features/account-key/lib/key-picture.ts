import { downloadFile } from "#/lib/download.ts";
import { keyLink } from "@aqmoney/core/connect/account-key.ts";
import { qrCode } from "@aqmoney/core/lib/qr.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const WIDTH = 1000;
const CODE = 640;

/** The key as a picture to keep: its code, which any camera opens the account with, and its text to type. */
async function keyPicture(text: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = 1240;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No canvas");
  }
  const write = (line: string, y: number, font: string) => {
    context.font = font;
    context.fillText(line, WIDTH / 2, y, WIDTH - 80);
  };
  // black on white, whatever the theme: it may be printed, and a camera reads it only so
  context.fillStyle = "#fff";
  context.fillRect(0, 0, WIDTH, canvas.height);
  context.fillStyle = "#000";
  context.textAlign = "center";
  const sans = getComputedStyle(document.body).fontFamily;
  write(m.app_name(), 110, `600 56px ${sans}`);
  write(m.account_key(), 170, `400 34px ${sans}`);
  const { path, size } = qrCode(keyLink(text, location.origin));
  context.save();
  context.translate((WIDTH - CODE) / 2, 200);
  context.scale(CODE / size, CODE / size);
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- a canvas, not an array
  context.fill(new Path2D(path));
  context.restore();
  keyLines(text).forEach((line, at) =>
    write(line, 910 + at * 56, "500 42px ui-monospace, monospace"),
  );
  write(m.account_key_warning(), 1180, `400 28px ${sans}`);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))));
  });
}

/** The key as it is shown: three groups a line, then its server when it is not ours. */
export function keyLines(text: string): ReadonlyArray<string> {
  const [key = "", server] = text.split("@");
  return [...(key.match(/.{14}(?=-|$)/g) ?? []), ...(server ? [`@${server}`] : [])];
}

/** Hands the picture to the reader: to the phone's own sheet, which puts it among the photos, or as a download. */
export async function saveKeyPicture(text: string): Promise<void> {
  const name = "aqmoney-key.png";
  const picture = await keyPicture(text);
  const files = [new File([picture], name, { type: picture.type })];
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files })) {
    await navigator.share({ files });
    return;
  }
  downloadFile(name, picture, picture.type);
}
