# Running the AqMoney server

`@aqmoney/server` (`apps/server`) keeps accounts that only their readers can open ([encryption](../internals/encryption.md)), beside public data: currencies, their rates and countries. It has one SQLite database and runs in one of two ways, with the same routes and the same tables:

- on Cloudflare, as the Worker `aqmoney-api` with the database inside one Durable Object. Ours, `https://api.aqmoney.app`, runs this way on the free plan;
- on Node 24, as one process and one SQLite file, from the image CI publishes. The sections from Configuration on are about this one unless they say otherwise.

Whoever runs a server sees how many accounts it has, how many people share each, how large they are and when they change. They cannot see what is in one. The one exception is an account whose owner connected an [AI assistant](assistants.md): the server has its key for as long as it answers the assistant's requests (`/mcp`).

## Run it on Cloudflare

`apps/server/wrangler.jsonc` is the Worker: its domain, its settings (the variables below), and the cron that fetches exchange rates every six hours. `src/worker.ts` answers what needs no database itself (`src/workerEdge.ts`) and wakes the one Durable Object for the rest. Assistants have a Durable Object each login, which keeps nothing and never shares memory with the database. `.github/workflows/ci.yml` deploys `main` once its checks pass, in this repository only.

For your own, change the name, the domain and the `vars` in `wrangler.jsonc`, then from `apps/server`:

```sh
vp exec wrangler deploy
```

The domain must have no DNS record yet. Delete one that points to an older server just before the deploy.

The free plan's daily limits are counted for the whole Cloudflare account and reset at 00:00 UTC. The one to watch is 100,000 rows written: a save writes a few rows, however many transactions it holds. Past a limit the API stops for everyone until the reset. Nothing is billed.

### Move, copy or restore its database

The Worker has no routes for this. A second entry, `src/maintenance.ts`, takes its place meanwhile: apps get a 503 and keep their changes to send later, and only the holder of a token reaches the data. From `apps/server`:

```sh
export AQMONEY_MAINTENANCE_TOKEN=$(openssl rand -hex 32)
printf %s "$AQMONEY_MAINTENANCE_TOKEN" | vp exec wrangler secret put AQMONEY_MAINTENANCE_TOKEN
vp exec wrangler deploy src/maintenance.ts   # give it half a minute to reach every location

# One of:
node src/bin.ts worker dump --url https://api.example.com --db backup.db
node src/bin.ts worker load --url https://api.example.com --db aqmoney.db
node src/bin.ts worker restore --url https://api.example.com --at 2026-12-30T10:00:00Z

vp exec wrangler deploy                      # the API again
vp exec wrangler secret delete AQMONEY_MAINTENANCE_TOKEN
```

- `dump` writes a SQLite file that the Node server opens as its own, so it is a backup and the way back.
- `load` puts such a file into the Worker in one transaction. It refuses a database that has accounts unless given `--replace`. Both compare every row afterwards.
- `restore` returns the database to any moment of the last 30 days, which Cloudflare keeps by itself.

To move a Node server's data, deploy `src/maintenance.ts` first with `workers_dev` on and no `routes`, and load through the `workers.dev` address: the domain then moves only once the data is there. Stop the Node server before copying its file, so that nothing is written to it afterwards. Do not merge to `main` in the meantime: the deploy would put the API back.

## Configuration

Every setting of `serve` is a flag with an environment variable behind it. The flag wins.

| Flag            | Variable              | Default                 | Meaning                                                                                                                                                                                                                                                                                                                 |
| --------------- | --------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--host`        | `AQMONEY_HOST`        | `127.0.0.1`             | Address to listen on.                                                                                                                                                                                                                                                                                                   |
| `--port`        | `AQMONEY_PORT`        | `8080`                  | Port to listen on.                                                                                                                                                                                                                                                                                                      |
| `--db`          | `AQMONEY_DB`          | `data/aqmoney.db`       | The SQLite file, created if missing. Relative to the working directory.                                                                                                                                                                                                                                                 |
| `--web-origins` | `AQMONEY_WEB_ORIGINS` | `http://localhost:3000` | Origins of the web app, comma-separated. A browser may call the server only from them.                                                                                                                                                                                                                                  |
| `--sign-up`     | `AQMONEY_SIGN_UP`     | `false`                 | Let anyone make an account.                                                                                                                                                                                                                                                                                             |
| `--ip-header`   | `AQMONEY_IP_HEADER`   | none                    | The header in which the proxy in front names the caller's address, such as `cf-connecting-ip`. The limits on new accounts and on passwords of old ones count by it. Set it only when every request comes through that proxy: a caller could otherwise write it. Behind a proxy without it, all callers share one limit. |
| `--rate-burst`  | `AQMONEY_RATE_BURST`  | `120`                   | Request limit of one login: requests in a burst.                                                                                                                                                                                                                                                                        |
| `--rate-every`  | `AQMONEY_RATE_EVERY`  | `500 millis`            | Request limit of one login: time for one request to come back.                                                                                                                                                                                                                                                          |
| `--rates-every` | `AQMONEY_RATES_EVERY` | `6 hours`               | How often exchange rates are fetched. `0` for never.                                                                                                                                                                                                                                                                    |

`rates fetch` takes `--db` and nothing else from the table. It opens the same file as `serve`, and is safe to run while that is running.

## Use it from the app

On the sign-in screen pick **Own server** and type the server's address. It must list the app's origin in `AQMONEY_WEB_ORIGINS`, and be served over https, except on `localhost` and `127.0.0.1`.

Accounts are made in the app, for their keys are made there: the server has no command for it, no list of people and nothing to reset. Run it with `AQMONEY_SIGN_UP=true` while you make yours and turn it off afterwards. People you share an account with need no sign-up: the account's owner lets them in from the app's Settings, under Members ([rules](../internals/shared-access.md)).

A currency is offered once it has an exchange rate; the ruble always has one. `serve` fetches rates when it starts, unless `AQMONEY_RATES_EVERY` is `0`.

## Accounts from before they were encrypted

Up to version 1.15 an account had an email and a password, and the server could read it. Version 1.16 does one thing with such an account: the app takes it out with the email and the password, seals it into one of its own, compares the two and has the old one deleted (`/v1/move`). Everything else that served these accounts is gone: the ZenMoney-compatible API and the sign-in for other apps.

Keep `AQMONEY_AUTH_SECRET` in the environment of such a server until every account has moved. It opens the ZenMoney tokens that people saved on it; without it an account moves without its token. A server that never had such accounts needs no secret.

Each becomes a new account, so keep `AQMONEY_SIGN_UP=true` while they move.

A moved account is overwritten in the database file. Some of its words stay in the journal beside it (`aqmoney.db-wal`) until the server is stopped, and all of it in copies of the file. When the last one has moved, restart the server and delete the copies, those in `backups/` and your own.

## Run it locally

```sh
vp run @aqmoney/server#dev                     # restarts on change
vp run @aqmoney/server#start                   # no watcher
```

Both read `apps/server/.env`, when there is one (`.env.example` lists the settings). Run another command from `apps/server` the same way:

```sh
node --env-file-if-exists=.env src/bin.ts rates fetch
node --env-file-if-exists=.env src/bin.ts --help
```

`GET /health` answers `ok` once the database is migrated.

The API reference is at `/docs` (`/` redirects there), and its OpenAPI document at `/openapi.json`. Both come from `apps/server/src/docs/Api.ts`, and so does what the Worker lets through: a route that is not there is not reached on Cloudflare. Only `/mcp`, which speaks MCP, is in neither.

## Run it in a container

Build from the repository root. The build needs the workspace's lockfile, catalog and patches, which live there.

```sh
docker build -f apps/server/Dockerfile -t aqmoney-server .
docker run -d --name aqmoney-server --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v aqmoney:/data \
  -e AQMONEY_WEB_ORIGINS=https://money.example.com \
  -e AQMONEY_SIGN_UP=true \
  aqmoney-server
```

The image listens on `0.0.0.0:8080` and keeps the database at `/data/aqmoney.db`, on the volume. It runs as the `node` user. Put TLS in front of it with a reverse proxy.

The image's health check calls `/health` on `AQMONEY_PORT`. Change the port with that variable, not with `--port`, or the check will fail.

The image runs `aqmoney-server serve`. Anything after the image name replaces `serve`, and `aqmoney-server` is on the path inside the container:

```sh
docker run --rm aqmoney-server --help
docker exec aqmoney-server aqmoney-server rates fetch
```

`docker stop` ends the server cleanly. It exits with code 130.

## Receipts

The server answers a receipt by the text of its QR code, for a signed-in app: the fiscal operators answer no browser. It asks `consumer.wofd.kz` and `consumer.kofd.kz` at their own fixed addresses. A receipt of any other operator, Russian ones among them, is answered "not found". The code is neither kept nor logged. An app signed in to ZenMoney gets its receipts from ZenMoney and is not limited this way.

## Back up the database file

All state is the SQLite file. It runs in WAL mode, so recent writes sit in `aqmoney.db-wal` beside it. Do not copy `aqmoney.db` alone from a running server.

Take a consistent copy while the server runs, then move it off the volume:

```sh
docker exec aqmoney-server node -e \
  "new (require('node:sqlite').DatabaseSync)('/data/aqmoney.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker cp aqmoney-server:/data/backup.db ./aqmoney-$(date +%F).db
docker exec aqmoney-server rm /data/backup.db
```

`VACUUM INTO` refuses to overwrite a file, so remove the copy after taking it. Outside a container, `sqlite3 data/aqmoney.db ".backup backup.db"` does the same.

To restore, stop the server, replace `aqmoney.db` with the copy, delete `aqmoney.db-wal` and `aqmoney.db-shm`, and start it again. The accounts in a copy are sealed. One that holds accounts from before they were encrypted holds their finances in the clear and their password hashes: store it as you would store those.

A person's own data leaves from the app, as a backup file ([format](../internals/backup.md)).

## Upgrade

1. Back up the database.
2. Build the new image, or pull a published one: `ghcr.io/qaralabs/aqmoney-server:latest` is the last release, and `:x.y.z` a given one, the same version as the app it was released with. `:main` is every change to the server on `main` (`.github/workflows/build-server.yml`), also tagged with its commit.
3. Replace the container, keeping the volume: `docker rm -f aqmoney-server`, then the `docker run` above.

The server applies pending database migrations when it starts, before it answers `/health`. So does every other command. Before it applies any, it copies the database to `backups/` beside the file (`/data/backups` in the image) and keeps the last five copies. Migrations only go forward: to return to an older version, restore the copy taken before the upgrade. The copies are on the same disk, so they cover a bad migration and not a lost machine.
