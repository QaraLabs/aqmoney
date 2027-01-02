// Configuration loading for `aqmoney-mcp`: HTTPS-only server validation and race-safe key file reads.
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import process from "node:process";

import { readAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const DEFAULT_SERVER = "https://api.aqmoney.app";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_KEY_FILE_BYTES = 4096;

export class StartupError extends Schema.TaggedError<StartupError>()("StartupError", {
  message: Schema.String,
}) {}

const failStartup = (message: string) => Effect.fail(new StartupError({ message }));

/**
 * Validates and normalizes `AQMONEY_SERVER` (matching `server-address.ts`): requires `https:`
 * except on loopback (`localhost`, `127.0.0.1`, `[::1]`), and rejects credentials, query strings
 * and fragments. Returns undefined when invalid.
 */
export function parseServerUrl(input: string): string | undefined {
  const text = input.trim();
  if (text === "") {
    return undefined;
  }
  if (!URL.canParse(text)) {
    return undefined;
  }
  const url = new URL(text);
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (
    !secure ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    return undefined;
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

const errorCode = (error: unknown): string | undefined =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;

/**
 * Opens `AQMONEY_KEY_FILE` non-blockingly without following symlinks, checks `fstat` on the open
 * descriptor (regular file, no group/other permissions, small size), and reads from the same fd.
 */
export const readKeyFromFile = Effect.fnUntraced(function* (filePath: string) {
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);
  return yield* Effect.tryPromise({
    try: async () => {
      const handle = await open(filePath, flags);
      try {
        const info = await handle.stat();
        if (!info.isFile()) {
          return { error: "AQMONEY_KEY_FILE must be a regular file." } as const;
        }
        if ((info.mode & 0o077) !== 0) {
          return {
            error: "AQMONEY_KEY_FILE is readable by other users; restrict it with chmod 600.",
          } as const;
        }
        if (info.size > MAX_KEY_FILE_BYTES) {
          return { error: "AQMONEY_KEY_FILE is too large to be an account key." } as const;
        }
        return { text: (await handle.readFile("utf8")).trim() } as const;
      } finally {
        await handle.close();
      }
    },
    catch: (error) =>
      new StartupError({
        message:
          errorCode(error) === "ELOOP"
            ? "AQMONEY_KEY_FILE must be a regular file, not a symlink."
            : "Could not read AQMONEY_KEY_FILE.",
      }),
  }).pipe(
    Effect.flatMap((result) =>
      "error" in result ? failStartup(result.error) : Effect.succeed(result.text),
    ),
  );
});

export const loadConfig = Effect.fnUntraced(function* (
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const keyEnv = env["AQMONEY_KEY"]?.trim() ?? "";
  const keyFile = env["AQMONEY_KEY_FILE"]?.trim() ?? "";
  let keyText: string;
  if (keyEnv !== "") {
    keyText = keyEnv;
  } else if (keyFile !== "") {
    keyText = yield* readKeyFromFile(keyFile);
  } else {
    return yield* failStartup("Missing account key: set AQMONEY_KEY or AQMONEY_KEY_FILE.");
  }
  const key: Bytes | undefined = readAccountKey(keyText);
  if (key === undefined) {
    return yield* failStartup("Invalid account key: check AQMONEY_KEY or AQMONEY_KEY_FILE.");
  }
  const rawServer = env["AQMONEY_SERVER"]?.trim() || DEFAULT_SERVER;
  const server = parseServerUrl(rawServer);
  if (server === undefined) {
    return yield* failStartup(
      "Invalid AQMONEY_SERVER: must use https (http only for localhost, 127.0.0.1 or [::1]), with no credentials, query or fragment.",
    );
  }
  return { key, server };
});
