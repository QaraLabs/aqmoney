# Server agent guide

`@aqmoney/server` behaves like ZenMoney's API, so AqMoney can run against our own backend. It runs
as a Cloudflare Worker (ours) and on Node (self-hosted), from the same services. It is modelled on t3code's `apps/server`. Before writing Effect code, read
`.repos/effect/LLMS.md` and the example it links for the task, and look at how
`.repos/t3code/apps/server` solves the same problem (`vp run sync:repos` fetches both). Effect's
API changes between versions: trust that checkout, which matches the installed version, over
memory.

These rules replace the root guide's "TypeScript and React" section for this package. Everything
else in the root guide applies.

## Stack

- **Effect 4** for everything that runs: services and layers, `effect/http` for the server,
  `effect/cli` for commands, `Schema` for every boundary, `Schema.TaggedError` for failures,
  Effect logging. No zod here.
- **SQLite**: a Durable Object's storage on Cloudflare, one file through `node:sqlite` on Node.
  **Drizzle 1.0** (`effect-sqlite-do` and `effect-sqlite-node`) for tables and queries: a query is
  an Effect. A Durable Object takes at most 100 bound parameters and 5 terms of a `UNION` in a
  statement, so pass a list as one JSON parameter (`IN (SELECT value FROM json_each(?))`). Tests
  run under those limits (`src/workerLimits.ts`).
- **better-auth** for accounts, sessions and OAuth (its `oauth-provider` and `cimd` plugins). It
  is the one promise-based part; it lives behind the `Auth` service and nothing else imports it.
  `oauth/` puts ZenMoney's paths, answers and our login and consent pages in front of the
  provider's endpoints, which are not served themselves.
- Node runs the source directly (`node src/bin.ts`), so only erasable syntax: no enums,
  namespaces or parameter properties, and relative imports end in `.ts`.
- Tests are `@effect/vitest` on `vite-plus/test` (`it.effect`, `it.layer`).

## Layout

- `src/bin.ts` runs the CLI; `src/cli.ts` is the root command and `src/cli/` its subcommands.
- `src/config.ts` is `ServerConfig`, what `serve` was told. `src/server.ts` composes the layers:
  `layerApp` for `serve`, `layerAdmin` for the commands that only open the database.
  `src/worker.ts` is the Cloudflare entry and `src/api.ts` the routes and services both share:
  nothing in `api.ts` may need Node's file system or processes. `src/maintenance.ts` is the entry
  that takes the Worker's place while its database is moved or restored.
  `src/http.ts` holds routes and middleware that belong to no feature.
- A feature is a folder (`auth/`, `oauth/`, `sync/`, `suggest/`, `mcp/`, `users/`,
  `dictionary/`, `rates/`, `zenmoney/`, `receipts/`, ...) with
  one module per service and an `http.ts` for its routes. `persistence/` holds `Database`, its
  two layers (`DurableDatabase.ts`, `NodeDatabase.ts`) and the Drizzle tables
  (`persistence/schema/`).
- `src/http/zenmoney.ts` holds the responses and body limits every ZenMoney-compatible route
  shares. `src/json/` keeps a number's source text through a parse and a write, and `src/money/`
  is the only place amounts are added up.
- `testdata/probes/` holds recordings of ZenMoney's own answers, made on a throwaway account;
  `src/sync/replay.test.ts`, `src/suggest/replay.test.ts`, `src/oauth/replay.test.ts`,
  `src/mcp/http.test.ts` and `src/receipts/Receipts.test.ts` replay them.
  [`docs/protocol/unknowns.md`](docs/protocol/unknowns.md) lists what no recording settles and
  what this server does there.
  [`docs/protocol/sources.md`](docs/protocol/sources.md) lists ZenMoney's public repositories,
  their licences and how they are used.
- A live call to ZenMoney is made only to answer what the recordings cannot, and only on a test
  account: `ZENMONEY_TEST_TOKEN` in the file `ZENMONEY_ENV_FILE` names. Never print, log, copy or
  commit the token, and send it nowhere but `api.zenmoney.ru`. Use `tools/probe/zm.py`, one
  process at a time, and keep its pacing: ZenMoney rate-limits. Back the account up first, prefix
  what you create with `aqprobe`, delete it afterwards and compare with the backup. Never send
  another user's id, never write system entities (instrument, company, country), and do no load
  or security testing. Run `tools/probe/sanitize.py` on the logs before one becomes a recording.
- `mcp/` answers our MCP tools at `/mcp`: `Mcp.ts` runs a tool, `Ledger.ts` is what a tool reads
  and writes through, `catalog.json` is what clients are told, and the other modules hold the
  tools. [`docs/protocol/mcp-implementation.md`](docs/protocol/mcp-implementation.md) says what
  they do.
- `receipts/` answers `/parse_qr_code/` from the fiscal operators' own endpoints. It asks only the
  fixed addresses in `Receipts.ts`, never the address in a QR code.

## Rules

- A service module, in order: imports, errors and schemas, the `Context.Service` class with its
  interface inline, a private `make`, then `layer`. Dependencies come from the environment
  (`yield* Database.Database`), not as arguments.
- Import Effect modules as namespaces from their subpaths (`import * as Effect from
  "effect/Effect"`), and a service module the same way (`import * as Auth from "./Auth.ts"`, then
  `Auth.Auth` and `Auth.layer`).
- A route handler decodes the request, calls one service method and maps its errors to a
  response. Logic lives in the service, where the CLI and other transports reach it too.
- Reusable effectful functions are `Effect.fn("Service.operation")`; `Effect.gen` is for inline
  programs and layer construction.
- Errors carry structured fields and a fixed message, never a payload, token or amount. Nothing
  logs a request body or a URL: auth links carry tokens in theirs.
- No `runPromise` outside an entry (`bin.ts`, `worker.ts`, `maintenance.ts`) and an adapter for a promise-based library.
- ZenMoney-compatible routes follow the recorded behaviour, odd choices included. Where it is not
  known, say so in the code; do not present a guess as ZenMoney's.

## Database changes

Edit or add a table under `src/persistence/schema/`, then run
`vp run @aqmoney/server#db:generate` and commit the new folder under `drizzle/`, adding it to
`src/persistence/migrations.ts`, which the Worker reads instead of the folder. The server
applies pending migrations at start. Never edit a committed migration.

`persistence/schema/auth.ts` belongs to better-auth. After changing `src/auth/options.ts` (a
plugin, a field), regenerate it, then write the migration as above:

```sh
pnpm dlx auth@<the better-auth version> generate --config auth.config.ts --output src/persistence/schema/auth.ts -y
```

Delete the `relations(...)` block the CLI appends and the `relations` import: that is the
pre-1.0 Drizzle API.

## Run

```sh
cp .env.example .env      # set AQMONEY_AUTH_SECRET
vp run @aqmoney/server#dev
```

[`docs/operations/server.md`](../../docs/operations/server.md) is the runbook: every setting, the
container, and the commands that manage users, tokens, OAuth clients, exchange rates and the
Worker's database. Keep it in step with the flags.
