import { readFileSync } from "node:fs";

import { FRAME_HOSTS } from "@aqmoney/core/transaction-editor/receipt.ts";
import { expect, it } from "vite-plus/test";

import { buildContentSecurityPolicy } from "#/lib/csp.ts";

const sources = FRAME_HOSTS.map((host) => `https://${host}`).join(" ");

it("public/_headers lets the app frame receipts", () => {
  const policy = readFileSync("public/_headers", "utf8");
  expect(policy).toContain(`frame-src ${sources};`);
});

it("worker CSP lets the app frame receipts", () => {
  expect(buildContentSecurityPolicy()).toContain(`frame-src ${sources};`);
});
