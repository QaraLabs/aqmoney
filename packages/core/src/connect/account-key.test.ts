import { expect, it } from "vite-plus/test";

import { AQMONEY_SERVER } from "#/shared/api/aqmoney/server-address.ts";

import { makeKey, readSignIn } from "./account-key.ts";

it("reads a key back, with the server it is for", () => {
  const ours = makeKey();
  expect(ours.signIn.server).toBe(AQMONEY_SERVER);
  expect(ours.text).toMatch(/^([0-9A-Z]{4}-){8}[0-9A-Z]{4}$/);
  expect(readSignIn(ours.text)).toEqual(ours.signIn);
  expect(readSignIn(` ${ours.text.toLowerCase().replaceAll("-", " ")}\n`)?.token).toBe(
    ours.signIn.token,
  );

  const own = makeKey("https://money.example.com");
  expect(own.signIn.server).toBe("https://money.example.com");
  expect(own.text).toMatch(/@money\.example\.com$/);
  expect(readSignIn(own.text)).toEqual(own.signIn);
  const local = makeKey("http://127.0.0.1:8787");
  expect(readSignIn(local.text)?.server).toBe("http://127.0.0.1:8787");
  // one without an address, for a server the reader named beside it
  expect(readSignIn(ours.text, "https://money.example.com")?.server).toBe(
    "https://money.example.com",
  );
});

it("takes nothing else for a key", () => {
  const { text } = makeKey();
  for (const wrong of ["", "a password", text.slice(1), `${text}@`, `${text}@http://example.com`]) {
    expect(readSignIn(wrong)).toBeUndefined();
  }
});
