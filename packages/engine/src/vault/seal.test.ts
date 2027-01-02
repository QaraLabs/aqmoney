import { describe, expect, it } from "vite-plus/test";

import { newAccountKey, readAccountKey, showAccountKey } from "./accountKey.ts";
import { fromFrames, toFrames } from "./frames.ts";
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from "./primitives.ts";
import { derive, open, openJson, paddedSize, seal, sealJson, Unreadable } from "./seal.ts";

const asIs = (value: unknown) => value;

const key = new Uint8Array(32).fill(7);

describe("seal", () => {
  it("opens what it sealed, and never seals the same thing the same way", async () => {
    const data = utf8("Зарплата 450 000 ₸");
    const [one, two] = [await seal(key, data, ["entry", 1]), await seal(key, data, ["entry", 1])];
    expect(fromUtf8(await open(key, one, ["entry", 1]))).toBe("Зарплата 450 000 ₸");
    expect(toBase64(one)).not.toBe(toBase64(two));
  });

  it("refuses another key, another place, and any changed byte", async () => {
    const sealed = await sealJson(key, { amount: 1 }, ["entry", "vault", 3, false]);
    await expect(
      openJson(randomBytes(32), sealed, ["entry", "vault", 3, false], asIs),
    ).rejects.toThrow(Unreadable);
    for (const place of [
      ["entry", "vault", 4, false],
      ["entry", "vault", 3, true],
      ["entry", "vault", "3", false],
      ["record", "vault", 3, false],
    ] as const) {
      await expect(openJson(key, sealed, place, asIs)).rejects.toThrow(Unreadable);
    }
    for (const at of [0, 1, 13, sealed.length - 1]) {
      const changed = Uint8Array.from(sealed);
      changed[at] = (changed[at] ?? 0) ^ 1;
      await expect(openJson(key, changed, ["entry", "vault", 3, false], asIs)).rejects.toThrow(
        Unreadable,
      );
    }
    await expect(
      openJson(key, sealed.subarray(0, 20), ["entry", "vault", 3, false], asIs),
    ).rejects.toThrow(Unreadable);
  });

  it("says little of the size", async () => {
    const sizes = await Promise.all(
      ["a", "a longer comment", "x".repeat(300)].map(
        async (text) => (await seal(key, utf8(text), ["entry"])).length,
      ),
    );
    expect(new Set(sizes).size).toBe(1);
    for (const length of [1, 1024, 1025, 5000, 1_000_000, 30_000_000]) {
      expect(paddedSize(length)).toBeGreaterThanOrEqual(length);
      expect(paddedSize(length)).toBeLessThanOrEqual(Math.max(1024, length * 1.12));
    }
  });

  it("opens what the format once was: other devices hold it", async () => {
    // made once by this code; a change that breaks it breaks every account
    const sealed = fromBase64(FIXTURE);
    expect(
      await openJson(derive(key, "entries"), sealed, ["entry", "v", 1, 1, true, ""], asIs),
    ).toEqual({
      put: [["tag", "a", { id: "a", title: "Еда" }]],
      remove: [],
      tombstones: [],
    });
  });
});

describe("the account key", () => {
  it("reads back however it was typed", () => {
    const made = newAccountKey();
    const shown = showAccountKey(made);
    expect(shown).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){8}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(readAccountKey(shown)).toEqual(made);
    expect(readAccountKey(` ${shown.toLowerCase().replaceAll("-", " – ")}\n`)).toEqual(made);
    const zeros = new Uint8Array(20);
    const typed = showAccountKey(zeros).replaceAll("0", "o");
    expect(readAccountKey(typed)).toEqual(zeros);
  });

  it("is not read with a mistake in it", () => {
    const shown = showAccountKey(new Uint8Array(20).fill(5));
    const swapped = shown.replace(/^(.)(.)/, "$2$1");
    expect(swapped).not.toBe(shown);
    expect(readAccountKey(swapped)).toBeUndefined();
    expect(readAccountKey(shown.slice(0, -1))).toBeUndefined();
    expect(readAccountKey("")).toBeUndefined();
    expect(readAccountKey("correct horse battery staple")).toBeUndefined();
  });
});

it("frames carry entries whole", () => {
  const frames = [
    { header: { seq: 1, note: "é" }, data: randomBytes(3) },
    { header: { seq: 2 }, data: new Uint8Array(0) },
  ];
  const bytes = toFrames(frames);
  expect(fromFrames(bytes)).toEqual(frames);
  expect(fromFrames(new Uint8Array(0))).toEqual([]);
  expect(fromFrames(bytes.subarray(0, bytes.length - 1))).toBeUndefined();
  expect(fromFrames(utf8("not frames"))).toBeUndefined();
});

const FIXTURE =
  "AR1MA_wYRZt2kEkrgqlX2zb7GVyd-hJ1LJbujdzH7a1lx9HmgydwM__HBiPM_IZjZLZpdhNPQ8Q2G_x93ByydM8L1rWwL4F4E1yz3PZdfozZKKMoruKhqxNAyzqAAHrAtaelzH5Jn93eXaukJr_KtJpPZyEyAlDpB_oc_Nt80ktMlxDKmUP_jfJzSfRqZliXoOwfFZj6gSr8D5rueUFJoq4eQL8H729uSwls6R_-qYcY9F4a2QygLRTvo1L7Y2yBwpdubVds7kKEHqLtPLeKNtX191QXrlTWPELiH7SrC7aUwO9Y_yVvWrC-tPENYHRY2fKWjLsXOVisf_DjhLoYVUVVwbOY-6GmxbnWscatdxMsZkhJYFbROQkor4jHmny3R0GSwWrOtyZSDM34Ou4rw4cFfOTng0R7QbltzankJX8NhfITgvCAcgqqpFd5-8XR_piL2mezN3z6TAvTXT2dal6X3fttQb_ena8VhZOVnJ4JbV58P-BA5ABtc7IlL3zrkQ3NFD7j1y_CcYpSWKyIS-jjtORtZ38LoRYSPHEzz7xhzXbuU7ByOKprbxqMvuGjsDEYr7HF7lX1R-9cOstkWfTYCedDnY6WDL4uLQsx4zy8Paeu-hUbMrE3PB0YD1l9-rO_P-DYciMt8LkNll2OpH5wiuSiJfhjKSUjTU2PJfl0lrsLmMoJtOOHJK92_i5b6_gviY0w3q8fs4rFGxT9P1zDu3xDRRji5APS_zcC6e31uuZN2Hq6Ck6r9x7KLeQ-DTg3M-F9lggiKDomj7P43ifq-K3L2QSdqSxJXNEnp66B6JK6dyb8TYnr-m7VI6t5kcf8MABbi8T5Kr9AwVrDZlnyPD7fvOxlMSTXfVdfYZR2SSVYRb1lHcRctVFlfgCXTLx4wZGwT0iLMez6OA17RiQTT6TMXuMK1R_lmFKGA-lAaYLceOlmt9xvJZF7AU-zaIaDAt_iPlaK0hF_sQ1KOxrFQJf9DggJecbFzL30LxIbWCLZ4LJg6HmzrW1-o0-t7NTM3ZhBmvuxAGu1QJiXcMX_r-WLUB18fD5qLoY16XDrxp71YDk29sxnskP92eH2gAyNG-x0CY3GsS8bUxJuJ6buKZdqXf8M1CDq66zfWs0f78x_KfWIiyQq5rTYS477bYKU2_7z_S155vgIzJASieEit6ptQw1yrESGSu0FiGJ4-btwxv0kh7PITwOYZ1iVC-SOl8uNRwjOk1cfuwPutcc5VQzQTMibfx8Uwkc6oUJehelRunFYp3kWQmQ5ASh9Uhv-olmprQfhwuxOUceS1GDPZBFHxGty3KQoaks0KOxJi29n2egCht_2In5MB6Ra1jMQAzXtP4MvZnVQwcU2G93LMDCXx_aYFFUb0V3mQU7vWvSmkGpYVhu6TMmV";
