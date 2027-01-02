import jsQR from "jsqr";
import { expect, it } from "vite-plus/test";

import { keyLink, makeKey, readSignIn } from "@aqmoney/core/connect/account-key.ts";
import { qrCode } from "@aqmoney/core/lib/qr.ts";
import { parseServerAddress } from "@aqmoney/core/shared/api/aqmoney/server-address.ts";

/** Each square of the code as this many pixels. */
const SCALE = 3;

it("is read back from a picture, with the longest address of a server too", () => {
  const address = `money.example.com/${"a".repeat(237)}`;
  for (const server of [undefined, parseServerAddress(address)]) {
    const { signIn, text } = makeKey(server);
    const { path, size } = qrCode(keyLink(text));
    const side = size * SCALE;
    const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
    for (const [, x, y] of path.matchAll(/M(\d+) (\d+)/g)) {
      for (let at = 0; at < SCALE * SCALE; at++) {
        const row = Number(y) * SCALE + Math.floor(at / SCALE);
        const start = (row * side + Number(x) * SCALE + (at % SCALE)) * 4;
        pixels.fill(0, start, start + 3);
      }
    }
    const read = jsQR(pixels, side, side)?.data ?? "";
    expect(read).toBe(keyLink(text));
    expect(readSignIn(read)).toEqual(signIn);
  }
});
