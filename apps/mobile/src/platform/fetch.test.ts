import { expect, it, vi } from "vite-plus/test";

import { browserFetch } from "./fetch.ts";

const failing = browserFetch(async () => {
  throw new Error("fetch failed: Could not connect to the server.");
});

it("fails with a TypeError when the server cannot be reached", async () => {
  await expect(failing("https://money.example")).rejects.toBeInstanceOf(TypeError);
});

it("fails with the signal's reason when the signal ended the request", async () => {
  const reason = new DOMException("The signal timed out.", "TimeoutError");
  const signal = AbortSignal.abort(reason);
  await expect(failing("https://money.example", { signal })).rejects.toBe(reason);
});

it("sends no cookies", async () => {
  const native = vi.fn<typeof fetch>(async () => new Response("ok"));
  await browserFetch(native)("https://money.example", { method: "POST" });
  expect(native).toHaveBeenCalledWith("https://money.example", {
    method: "POST",
    credentials: "omit",
  });
});
