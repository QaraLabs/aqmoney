// The Worker while its database is moved, copied or restored (docs/operations/server.md).
// `wrangler deploy src/maintenance.ts` puts it in place of worker.ts: apps are told to come back
// later, and only the holder of AQMONEY_MAINTENANCE_TOKEN reaches the data. The usual Worker has
// no such routes.
import { createHash, timingSafeEqual } from "node:crypto";

import type { DurableObjectState } from "@cloudflare/workers-types";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Copy from "./persistence/copy.ts";
import * as DurableDatabase from "./persistence/DurableDatabase.ts";

interface Env {
  LEDGER: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
  AQMONEY_MAINTENANCE_TOKEN?: string;
}

const decode = Schema.decodeUnknownSync(Copy.Copy);

export class Ledger {
  private readonly state: DurableObjectState;
  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request) {
    const { storage } = this.state;
    const url = new URL(request.url);
    const run: Copy.Run = (statement, ...values) =>
      storage.sql.exec(statement, ...values).toArray();
    if (request.method === "POST" && url.pathname === "/restore") {
      const bookmark = await storage.getBookmarkForTime(Number(url.searchParams.get("at")));
      await storage.onNextSessionRestoreBookmark(bookmark);
      // The object restarts from the bookmark, once this answer is out.
      setTimeout(() => this.state.abort("Restoring"), 100);
      return new Response(null, { status: 202 });
    }
    if (url.pathname !== "/copy") {
      return new Response(null, { status: 404 });
    }
    // Applies the migrations.
    await Effect.runPromise(Effect.scoped(Layer.build(DurableDatabase.layer(storage))));
    // shortcut: the whole database in one body and in memory, page by table past about 30 MB.
    if (request.method === "PUT") {
      const copy = decode(await request.json());
      if (Copy.hasAccounts(run) && url.searchParams.get("replace") !== "true") {
        return new Response(null, { status: 409 });
      }
      storage.transactionSync(() => Copy.write(run, copy));
    }
    return Response.json(Copy.read(run));
  }
}

/** Named in wrangler.jsonc, so it must be here. Nobody reaches it meanwhile. */
export class Assistants {}

const digest = (text: string) => createHash("sha256").update(text).digest();

export default {
  fetch(request: Request, env: Env) {
    const token = env.AQMONEY_MAINTENANCE_TOKEN;
    const given = request.headers.get("authorization") ?? "";
    if (!token || !timingSafeEqual(digest(given), digest(`Bearer ${token}`))) {
      return new Response(null, { status: 503, headers: { "retry-after": "300" } });
    }
    return env.LEDGER.getByName("primary").fetch(request);
  },
};
