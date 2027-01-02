// An open account as plain values, for a device to store: what opens it, the currencies and countries, and its entries as
// frames of bytes. What opens it is a secret, which the device seals.
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { fromKeyring, toKeyring } from "../vault/api.ts";
import { fromFrames, toFrames } from "../vault/frames.ts";
import type { Bytes } from "../vault/primitives.ts";
import type { Entry } from "../vault/Vault.ts";
import { Shared } from "./OpenAccount.ts";
import type { Kept, Place } from "./OpenAccount.ts";

const decodePlace = Schema.decodeUnknownOption(
  Schema.Struct({
    member: Schema.Number,
    owner: Schema.Boolean,
    epoch: Schema.Number,
    members: Schema.Array(Schema.Number),
    sealed: Schema.String,
    keyring: Schema.Unknown,
  }),
);
const decodeShared = Schema.decodeUnknownOption(Shared);
const decodeHeader = Schema.decodeUnknownOption(
  Schema.Struct({
    seq: Schema.Number,
    epoch: Schema.Number,
    copy: Schema.Boolean,
    prev: Schema.String,
  }),
);

export const fromPlace = (place: Place) => ({ ...place, keyring: fromKeyring(place.keyring) });

export const fromEntry = ({ data, ...header }: Entry): Bytes => toFrames([{ header, data }]);

function toEntry(bytes: Uint8Array): Entry | undefined {
  const [frame] = fromFrames(bytes) ?? [];
  const header = Option.getOrUndefined(decodeHeader(frame?.header));
  return frame && header && { ...header, data: frame.data };
}

/** What a device stored, in the order of the entries; undefined when it does not add up to an account. */
export function toKept(stored: {
  readonly place: unknown;
  readonly shared: unknown;
  readonly entries: ReadonlyArray<Uint8Array>;
}): Kept | undefined {
  const place = Option.getOrUndefined(decodePlace(stored.place));
  const keyring = place && toKeyring(place.keyring);
  const entries = stored.entries.map(toEntry);
  const whole = entries.filter((entry) => entry !== undefined);
  if (!place || !keyring || whole.length !== entries.length) {
    return undefined;
  }
  // Another tab may have left some from before the last full copy.
  const from = Math.max(
    whole.findLastIndex((entry) => entry.copy),
    0,
  );
  return {
    place: { ...place, keyring },
    entries: whole.slice(from),
    shared: Option.getOrUndefined(decodeShared(stored.shared)),
  };
}
