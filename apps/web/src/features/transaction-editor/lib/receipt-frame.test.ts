import { readFileSync } from "node:fs";

import { FRAME_HOSTS } from "@aqmoney/core/transaction-editor/receipt.ts";
import { expect, it } from "vite-plus/test";

it.each(["public/_headers", "src/server.ts"])("%s lets the app frame receipts", (file) => {
  const policy = readFileSync(file, "utf8");
  const sources = FRAME_HOSTS.map((host) => `https://${host}`).join(" ");
  expect(policy).toContain(`frame-src ${sources};`);
});
