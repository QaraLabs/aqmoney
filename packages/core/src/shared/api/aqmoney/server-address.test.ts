import { describe, expect, it } from "vite-plus/test";

import { parseServerAddress } from "./server-address.ts";

describe("parseServerAddress", () => {
  it("takes a host or a URL and drops the trailing slash", () => {
    expect(parseServerAddress(" money.example.com/ ")).toBe("https://money.example.com");
    expect(parseServerAddress("https://example.com:8443/aq/")).toBe("https://example.com:8443/aq");
    expect(parseServerAddress("http://localhost:8080")).toBe("http://localhost:8080");
    // as long as what is kept of it
    expect(parseServerAddress(`example.com/aq${"/".repeat(300)}`)).toBe("https://example.com/aq");
  });

  it("refuses what would send a password in the clear or somewhere unexpected", () => {
    for (const input of [
      "",
      "http://money.example.com",
      "https://user:secret@example.com",
      "https://example.com/?next=1",
      "https://example.com/#x",
      "javascript://alert(1)",
      "not a server",
      // with a key it would not fit a QR code
      `money.example.com/${"a".repeat(300)}`,
    ]) {
      expect(parseServerAddress(input)).toBeUndefined();
    }
  });
});
