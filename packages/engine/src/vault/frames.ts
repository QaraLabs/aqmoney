// How sealed entries travel: each one a JSON header and its bytes, both after their length. Base64 inside JSON would
// take a third more, and several times the memory on the server.
import { concat, fromUtf8, utf8 } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";

export interface Frame {
  readonly header: unknown;
  readonly data: Bytes;
}

const size = (length: number): Bytes => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, length);
  return bytes;
};

/** `data` may come in parts, so that a large entry is not put together twice. */
export const toFrames = (
  frames: ReadonlyArray<{
    readonly header: unknown;
    readonly data: Uint8Array | ReadonlyArray<Uint8Array>;
  }>,
): Bytes =>
  concat(
    ...frames.flatMap(({ header, data }) => {
      const text = utf8(JSON.stringify(header));
      const parts = ArrayBuffer.isView(data) ? [data] : data;
      const length = parts.reduce((sum, part) => sum + part.length, 0);
      return [size(text.length), text, size(length), ...parts];
    }),
  );

/** Undefined when the bytes are not whole frames. */
export function fromFrames(bytes: Uint8Array): Array<Frame> | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames: Array<Frame> = [];
  let at = 0;
  const take = (): Bytes => {
    const length = view.getUint32(at);
    const end = at + 4 + length;
    if (end > bytes.length) {
      throw new RangeError("A frame is cut");
    }
    const part = new Uint8Array(bytes.subarray(at + 4, end));
    at = end;
    return part;
  };
  try {
    while (at < bytes.length) {
      frames.push({ header: JSON.parse(fromUtf8(take())), data: take() });
    }
    return frames;
  } catch {
    return undefined;
  }
}
