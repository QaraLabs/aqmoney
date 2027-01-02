import * as Schema from "effect/Schema";

import * as Json from "./json/Json.ts";

export const probeUser = 1_000_001;
/** The recorded account's categories: ids as recorded, synthetic titles. */
export const probeTags = {
  "f1ec504e-4a51-4095-a945-a2c690b525fc": "Cafes",
  "33a04840-250b-4e33-8fb2-baee753b6634": "Home",
  "b1e7546b-40fd-41dc-8775-8884a0cd0461": "Groceries",
  "a89e6b4a-e6aa-4a63-ac7b-4a29b31ae680": "Subscriptions",
  "6fa6541f-bb20-42ff-aac7-f7af317f26bd": "Health",
};

const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    request: Schema.Struct({ body: Schema.Unknown }),
    response: Schema.Struct({ body: Schema.Unknown }),
  }),
);

// Raw JSON keeps the spelling of numbers in validation probes.
const files = import.meta.glob<string>("../testdata/probes/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
export const probes = (kind: "diff" | "suggest") =>
  Object.keys(files)
    .sort()
    .filter((path) => path.includes("-suggest-") === (kind === "suggest"))
    .map((path) => {
      const { request, response } = decode(Json.parse(files[path] ?? ""));
      return {
        file: path.slice(path.lastIndexOf("/") + 1),
        body: request.body,
        answer: response.body,
      };
    });
export type Probe = ReturnType<typeof probes>[number];
