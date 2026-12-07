// The pure parts of bank sync: sealing, ZenPlugins' descriptors, and the period of a sync.
import { assert, describe, it } from "@effect/vitest";

import { isSecret, readManifest, readPreferences } from "./manifest.ts";
import { fromDate, parseStartDate } from "./period.ts";
import { decodeKey, open, seal } from "./seal.ts";

describe("seal", () => {
  const key = decodeKey("ab".repeat(32)) ?? Buffer.alloc(0);

  it("reads a key of 32 bytes in hex or base64 and nothing else", () => {
    assert.strictEqual(key.length, 32);
    assert.deepStrictEqual(decodeKey(` ${key.toString("base64")}\n`), key);
    assert.deepStrictEqual(decodeKey(key.toString("base64url")), key);
    assert.isUndefined(decodeKey(""));
    assert.isUndefined(decodeKey("ab".repeat(16)));
    assert.isUndefined(decodeKey("a passphrase is not a key"));
  });

  it("opens what it sealed, only with the same key and for the same place", () => {
    const sealed = seal(key, `{"password":"secret"}`, "preferences:1");
    assert.notInclude(sealed.toString("latin1"), "secret");
    assert.strictEqual(open(key, sealed, "preferences:1"), `{"password":"secret"}`);
    // Each sealing has its own nonce.
    assert.notDeepEqual(seal(key, `{"password":"secret"}`, "preferences:1"), sealed);
    // Another row or column, another key, a changed byte, a cut value.
    assert.isUndefined(open(key, sealed, "preferences:2"));
    assert.isUndefined(open(key, sealed, "data:1"));
    assert.isUndefined(open(decodeKey("cd".repeat(32)) ?? key, sealed, "preferences:1"));
    const changed = Buffer.from(sealed);
    changed[14] = (changed[14] ?? 0) ^ 1;
    assert.isUndefined(open(key, changed, "preferences:1"));
    assert.isUndefined(open(key, sealed.subarray(0, 20), "preferences:1"));
  });
});

describe("ZenPlugins' descriptors", () => {
  it("reads a manifest", () => {
    assert.deepStrictEqual(
      readManifest(
        `<?xml version="1.0"?><!-- <id>no</id> --><provider><id> kaspi </id><company>4624</company>
         <description><![CDATA[Bank & <more>]]></description><codeRequired>true</codeRequired>
         <files><js>index.js</js></files></provider>`,
      ),
      { id: "kaspi", description: "Bank & <more>", company: 4624, codeRequired: true },
    );
    assert.deepStrictEqual(readManifest("<provider><id>x</id></provider>"), {
      id: "x",
      description: "",
      company: null,
      codeRequired: false,
    });
    assert.isUndefined(readManifest("<provider><company>1</company></provider>"));
    assert.isUndefined(readManifest("not xml <"));
  });

  it("reads a settings form", () => {
    const form = readPreferences(
      `<PreferenceScreen xmlns:android="http://schemas.android.com/apk/res/android">
         <EditTextPreference android:key="login" obligatory="true" android:title="Login &amp; phone"
           android:dialogMessage="As in the app"/>
         <EditTextPreference key="password" inputType="textPassword" title="Password"></EditTextPreference>
         <ListPreference android:key="period" android:entries="A|B" android:entryValues="1|2"
           android:defaultValue="2"/>
         <CheckBoxPreference android:key="cards" android:checked="true"/>
       </PreferenceScreen>`,
    );
    assert.deepStrictEqual(
      form?.map((field) => [field.key, field.kind, field.required, field.default]),
      [
        ["login", "text", true, ""],
        ["password", "text", false, ""],
        ["period", "list", false, "2"],
        ["cards", "checkbox", false, "true"],
      ],
    );
    const [login, password, period] = form ?? [];
    assert.deepStrictEqual([login?.title, login?.message], ["Login & phone", "As in the app"]);
    assert.deepStrictEqual(period?.options, [
      { value: "1", label: "A" },
      { value: "2", label: "B" },
    ]);
    assert.isTrue(password !== undefined && isSecret(password));
    assert.isFalse(login !== undefined && isSecret(login));
  });
});

describe("the period of a sync", () => {
  const now = new Date(2026, 5, 20, 12);

  it("reads the start date in the forms the apps write", () => {
    assert.strictEqual(
      parseStartDate("2026-01-02T03:04:05.000Z")?.toISOString(),
      "2026-01-02T03:04:05.000Z",
    );
    assert.deepStrictEqual(parseStartDate("2026-01-02"), new Date(2026, 0, 2));
    assert.deepStrictEqual(parseStartDate(" 2.1.2026 "), new Date(2026, 0, 2));
    assert.isUndefined(parseStartDate("2026-02-30"));
    assert.isUndefined(parseStartDate("yesterday"));
  });

  it("starts at the start date first, then two weeks before the last sync", () => {
    assert.deepStrictEqual(fromDate("2026-03-01", null, now), new Date(2026, 2, 1));
    // No start date: a year back.
    assert.deepStrictEqual(fromDate("", null, now), new Date(2025, 5, 20, 12));
    const lastSync = new Date(2026, 5, 18, 9).getTime() / 1000;
    assert.deepStrictEqual(fromDate("2026-03-01", lastSync, now), new Date(2026, 5, 4));
    // Never before the start date, never in the future.
    assert.deepStrictEqual(fromDate("2026-06-10", lastSync, now), new Date(2026, 5, 10));
    assert.deepStrictEqual(fromDate("2027-01-01", null, now), now);
  });
});
