// Replays the recorded OAuth and discovery requests (testdata/probes): the refusals of
// `/oauth2/authorize/` and `/oauth2/token/`, and the `/.well-known/` documents. ZenMoney answered
// them without a login, so they show no successful flow; OAuth.test.ts covers that.
import { createHash } from "node:crypto";

import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as Json from "../json/Json.ts";
import { loadProbes, sendProbe } from "../testing.ts";
import { layerServer } from "./testing.ts";

/** Express's weak ETag, as ZenMoney sends it. */
const etag = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  const hash = createHash("sha1").update(bytes).digest("base64").slice(0, 27);
  return `W/"${bytes.length.toString(16)}-${hash}"`;
};

// The one recorded value that is ZenMoney's name and not ours.
const renamed = (text: string) => text.replace('"Zenmoney MCP"', '"AqMoney MCP"');

const compared = [
  "Content-Type",
  "Access-Control-Allow-Origin",
  "Cache-Control",
  "Pragma",
  "Content-Security-Policy",
  "Referrer-Policy",
  "X-Frame-Options",
  "WWW-Authenticate",
];

// The discovery documents name the host they were recorded at.
it.layer(layerServer(undefined, "https://api.zenmoney.app"))(
  "the recordings of ZenMoney's OAuth",
  (it) => {
    it.effect("are answered as ZenMoney answered them", () =>
      Effect.gen(function* () {
        const probes = yield* loadProbes(
          (file) => file.includes("-oauth-") || file.includes("-wk-"),
        );
        const problems: Array<string> = [];
        for (const probe of probes) {
          const got = yield* sendProbe(probe);
          if (got.status !== probe.status) {
            problems.push(`${probe.file}: status ${got.status}, want ${probe.status}`);
            continue;
          }
          for (const name of compared) {
            const [gotHeader, wantHeader] = [
              got.headers[name.toLowerCase()] ?? "",
              probe.headers[name] ?? "",
            ];
            if (gotHeader !== wantHeader) {
              problems.push(`${probe.file}: header ${name} = "${gotHeader}", want "${wantHeader}"`);
            }
          }
          // A text body is the 404 page.
          const recorded =
            typeof probe.answer === "string" ? probe.answer : Json.stringify(probe.answer);
          const want = renamed(recorded);
          const wantTag = want === recorded ? probe.headers["ETag"] : etag(want);
          if (got.text !== want || got.headers["etag"] !== wantTag) {
            problems.push(`${probe.file}: ${got.text} (ETag ${got.headers["etag"]}), want ${want}`);
          }
        }
        assert.deepStrictEqual(problems, []);
        assert.strictEqual(probes.length, 7);
      }),
    );
  },
);
