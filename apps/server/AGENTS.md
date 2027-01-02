# Server agent guide

`@aqmoney/server` keeps accounts that only their readers' devices can open
([`docs/internals/encryption.md`](../../docs/internals/encryption.md)). It runs as a Cloudflare Worker
(ours) and on Node (self-hosted), from the same services. It is modelled on t3code's `apps/server`. Before
writing Effect code, read `.repos/effect/LLMS.md` and the example it links for the task, and look at how
`.repos/t3code/apps/server` solves the same problem (`vp run sync:repos` fetches both). Effect's API changes
between versions: trust that checkout, which matches the installed version, over memory.

These rules replace the root guide's "TypeScript and React" section for this package. Everything else in the
root guide applies.

## Stack

- **Effect 4** for everything that runs: services and layers, `effect/http` for the server, `effect/cli` for
  commands, `Schema` for every boundary, `Schema.TaggedError` for failures, Effect logging. No zod here.
- **SQLite**: a Durable Object's storage on Cloudflare, one file through `node:sqlite` on Node. **Drizzle 1.0**
  (`effect-sqlite-do` and `effect-sqlite-node`) for tables and queries: a query is an Effect. A Durable Object
  takes at most 100 bound parameters and 5 terms of a `UNION` in a statement, so pass a list as one JSON
  parameter (`IN (SELECT value FROM json_each(?))`). Tests run under those limits (`src/workerLimits.ts`).
- Node runs the source directly (`node src/bin.ts`), so only erasable syntax: no enums, namespaces or parameter
  properties, and relative imports end in `.ts`.
- Tests are `@effect/vitest` on `vite-plus/test` (`it.effect`, `it.layer`).

## Layout

- `src/bin.ts` runs the CLI; `src/cli.ts` is the root command and `src/cli/` its subcommands. `src/config.ts` is
  `ServerConfig`, what `serve` was told.
- `src/api.ts` is the routes and the services behind them, for both entries: nothing in it may need Node's file
  system or processes. `src/server.ts` is the server on Node. `src/worker.ts` is the Cloudflare entry, and
  `src/maintenance.ts` the one that takes its place while its database is moved or restored.
- `src/workerEdge.ts` answers on Cloudflare what needs no database. It lets through what the contract in
  `src/docs/Api.ts` names and nothing else, so a new route is added there too.
- A feature is a folder with one module per service and an `http.ts` for its routes: `vaults/` (accounts),
  `dictionary/` and `rates/` (currencies), `receipts/`, `mcp/` (assistants: `packages/mcp` over HTTP, a client of this
  server's own routes). `limits/` has the limits of requests, and
  `persistence/` holds `Database`, its two layers and the Drizzle tables (`persistence/schema/`).
- `move/` hands an account from before accounts were encrypted to its owner's app and deletes it. Nothing else
  touches those (`persistence/schema/old.ts`), and all of it goes once none is left.
- `receipts/` asks only the fixed addresses in `Receipts.ts`, never the address in a QR code.

## Rules

- This server must not be able to read an account. What an app sends about its reader arrives sealed, and a route
  that would take it in the clear does not belong here. The one exception is `/mcp` (`mcp/http.ts`): an assistant's request
  carries the reader's account key, and the account is open for as long as that request is answered. Nothing of it may
  reach a store, a log, or the memory of another request.
- A service module, in order: imports, errors and schemas, the `Context.Service` class with its interface inline, a
  private `make`, then `layer`. Dependencies come from the environment (`yield* Database.Database`), not as
  arguments.
- Import Effect modules as namespaces from their subpaths (`import * as Effect from "effect/Effect"`), and a
  service module the same way (`import * as Vaults from "./Vaults.ts"`, then `Vaults.Vaults` and `Vaults.layer`).
- A route handler decodes the request, calls one service method and maps its errors to a response. Logic lives in the
  service.
- Everything one request changes is one database transaction.
- Reusable effectful functions are `Effect.fn("Service.operation")`; `Effect.gen` is for inline programs and layer
  construction.
- Errors carry structured fields and a fixed message, never a payload, token or amount. Nothing logs a request body, a
  URL or an id.
- No `runPromise` outside an entry (`bin.ts`, `worker.ts`, `maintenance.ts`).

## Database changes

Edit or add a table under `src/persistence/schema/`, then run `vp run @aqmoney/server#db:generate` and commit the new
folder under `drizzle/`, adding it to `src/persistence/migrations.ts`, which the Worker reads instead of the folder.
The server applies pending migrations at start. Never edit a committed migration. A new table about an account must
go with it by cascade.

## Run

```sh
vp run @aqmoney/server#dev
```

[`docs/operations/server.md`](../../docs/operations/server.md) is the runbook: every setting, the container, the
Worker's database, backups. Keep it in step with the flags.
