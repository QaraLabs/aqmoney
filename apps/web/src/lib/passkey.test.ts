import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { askPasskey, makePasskey } from "./passkey.ts";

const salt = new Uint8Array(32);
const secret = Uint8Array.from({ length: 32 }, (_, at) => at);
const forgotten = vi.fn(async () => {});
const credentials = { create: vi.fn(), get: vi.fn() };
const named = (name: string) => new DOMException("", name);

/** What a browser answers with; without `first` it made no secret. */
const passkey = (first?: ArrayBuffer) => ({
  type: "public-key",
  rawId: new ArrayBuffer(4),
  authenticatorAttachment: "platform",
  getClientExtensionResults: () => ({ prf: first ? { results: { first } } : {} }),
});

beforeEach(() => {
  vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential: forgotten });
  vi.stubGlobal("location", { hostname: "money.example.com" });
  vi.stubGlobal("navigator", { credentials });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const make = () => makePasskey({ name: ({ day }) => day, salt });

describe("a passkey", () => {
  it("gives its secret when it is made, or when it is used first", async () => {
    credentials.create.mockResolvedValue(passkey(secret.buffer));
    expect(await make()).toMatchObject({ secret, here: true });
    expect(credentials.get).not.toHaveBeenCalled();
    credentials.create.mockResolvedValue(passkey());
    credentials.get.mockResolvedValue(passkey(secret.buffer));
    expect(await make()).toMatchObject({ secret });
    expect(forgotten).not.toHaveBeenCalled();
  });

  it("is not left behind when it makes no secret, or the reader turned its first use away", async () => {
    credentials.create.mockResolvedValue(passkey());
    credentials.get.mockResolvedValue(passkey());
    await expect(make()).rejects.toMatchObject({ code: "unsupported_passkey" });
    expect(forgotten).toHaveBeenCalledTimes(1);
    credentials.get.mockRejectedValue(named("NotAllowedError"));
    expect(await make()).toBeUndefined();
    expect(forgotten).toHaveBeenCalledTimes(2);
  });

  it("is no error when the reader turned the question away, and says why otherwise", async () => {
    credentials.create.mockRejectedValue(named("NotAllowedError"));
    credentials.get.mockRejectedValue(named("NotAllowedError"));
    expect(await make()).toBeUndefined();
    expect(await askPasskey(salt)).toBeUndefined();
    credentials.create.mockRejectedValue(named("InvalidStateError"));
    await expect(make()).rejects.toMatchObject({ code: "passkey_exists" });
    credentials.get.mockRejectedValue(named("SecurityError"));
    await expect(askPasskey(salt)).rejects.toMatchObject({ code: "unsupported_passkey" });
  });
});
