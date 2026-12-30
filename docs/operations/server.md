# Running the AqMoney server

`@aqmoney/server` (`apps/server`) is a ZenMoney-compatible API over one SQLite database. The web app can keep its data there. It runs in one of two ways, with the same routes and the same tables:

- on Cloudflare, as the Worker `aqmoney-api` with the database inside one Durable Object. Ours, `https://api.aqmoney.app`, runs this way on the free plan;
- on Node 24, as one process and one SQLite file, from the image CI publishes. The sections from Configuration on are about this one unless they say otherwise.

## Run it on Cloudflare

`apps/server/wrangler.jsonc` is the Worker: its domain, its settings (the variables below), and the cron that fetches exchange rates every six hours. `src/worker.ts` answers stateless requests (CORS preflights, OAuth discovery, OpenAPI, missing-auth rejections, and unknown paths) at the edge and fetches rates in the Worker before forwarding state reads and writes to the one Durable Object. `.github/workflows/ci.yml` deploys `main` once its checks pass, in this repository only.

For your own, change the name, the domain and the `vars` in `wrangler.jsonc`, then from `apps/server`:

```sh
echo "AQMONEY_AUTH_SECRET=$(openssl rand -base64 32)" > .env.worker
vp exec wrangler deploy --secrets-file .env.worker   # later deploys need no file
```

`AQMONEY_AUTH_SECRET` is the only secret. Move the file somewhere safe: Cloudflare does not show the secret again. The domain must have no DNS record yet. Delete one that points to an older server just before the deploy.

The free plan's daily limits are counted for the whole Cloudflare account and reset at 00:00 UTC. The one to watch is 100,000 rows written: a non-transfer transaction writes four to five rows counting its partial indexes (five to six for a transfer), so importing more than roughly 18,000–20,000 transactions in a day goes over it. Past a limit the API stops for every user until the reset. Nothing is billed.

### Move, copy or restore its database

The Worker has no routes for this. A second entry, `src/maintenance.ts`, takes its place meanwhile: apps get a 503 and keep their changes to send later, and only the holder of a token reaches the data. From `apps/server`:

```sh
export AQMONEY_MAINTENANCE_TOKEN=$(openssl rand -hex 32)
export AQMONEY_AUTH_SECRET=unused        # every command asks for it; these do not use it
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
- `load` puts such a file into the Worker in one transaction. It refuses a database that has users unless given `--replace`. Both compare every row afterwards.
- `restore` returns the database to any moment of the last 30 days, which Cloudflare keeps by itself.

Moving a Node server's data takes the same `AQMONEY_AUTH_SECRET`, or everyone is signed out. Deploy `src/maintenance.ts` first with `workers_dev` on and no `routes`, and load through the `workers.dev` address: the domain then moves only once the data is there. Stop the Node server before copying its file, so that nothing is written to it afterwards. Do not merge to `main` in the meantime: the deploy would put the API back.

## Configuration

Every setting of `serve` is a flag with an environment variable behind it. The flag wins.

| Flag            | Variable              | Default                 | Meaning                                                                                                                                                                                                                                                                                             |
| --------------- | --------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--host`        | `AQMONEY_HOST`        | `127.0.0.1`             | Address to listen on.                                                                                                                                                                                                                                                                               |
| `--port`        | `AQMONEY_PORT`        | `8080`                  | Port to listen on.                                                                                                                                                                                                                                                                                  |
| `--public-url`  | `AQMONEY_PUBLIC_URL`  | `http://localhost:8080` | Where clients reach the server. Auth URLs are built from it.                                                                                                                                                                                                                                        |
| `--db`          | `AQMONEY_DB`          | `data/aqmoney.db`       | The SQLite file, created if missing. Relative to the working directory.                                                                                                                                                                                                                             |
| `--web-origins` | `AQMONEY_WEB_ORIGINS` | `http://localhost:3000` | Origins of the web app, comma-separated. Only they may call the server's own routes from a browser, and an app served from them signs in without the consent page.                                                                                                                                  |
| `--sign-up`     | `AQMONEY_SIGN_UP`     | `false`                 | Let anyone create an account on the sign-up page. `user create` works either way.                                                                                                                                                                                                                   |
| `--ip-header`   | `AQMONEY_IP_HEADER`   | none                    | The header in which the proxy in front names the caller's address, such as `cf-connecting-ip`. The limits on sign-ins and sign-ups count by it. Set it only when every request comes through that proxy: a caller could otherwise write it. Behind a proxy without it, all callers share one limit. |
| `--rate-burst`  | `AQMONEY_RATE_BURST`  | `120`                   | Per-user request limit: requests in a burst.                                                                                                                                                                                                                                                        |
| `--rate-every`  | `AQMONEY_RATE_EVERY`  | `500 millis`            | Per-user request limit: time for one request to come back.                                                                                                                                                                                                                                          |
| `--rates-every` | `AQMONEY_RATES_EVERY` | `6 hours`               | How often exchange rates are fetched. `0` for never.                                                                                                                                                                                                                                                |

These are read from the environment only. These are secrets, which must never show in the process list:

- `AQMONEY_AUTH_SECRET` is required by every command. It signs sessions and encrypts the secrets of OAuth clients. Generate one with `openssl rand -base64 32` and keep it: a new secret signs every browser out and makes every OAuth client's secret wrong.
- `AQMONEY_PASSWORD` is the password of the user that `user create` makes. It is optional; see below.

The other commands (`user create`, `token create`, `client create`, `rates fetch`) take `--db` and nothing else from the table. They open the same file as `serve`, and are safe to run while it is running.

## Use it from the web app

On the sign-in screen pick **Own server** and type the server's `AQMONEY_PUBLIC_URL`. The server must list the app's origin in `AQMONEY_WEB_ORIGINS`, such as the origin of the app you open in the browser. It must be served over https, except on `localhost` and `127.0.0.1`.

## Move from ZenMoney

`POST /v1/import/zenmoney` with `{"token": "<ZenMoney token>"}` copies a ZenMoney account into a new account here. `POST /v1/sync/zenmoney` then syncs the two both ways; `"dryRun": true` only reports what it would do. The app offers both, the second as Sync with ZenMoney in Settings. The server uses the token for that run and does not store it.

## Saved setups and settings

A user may keep their ZenMoney token on the server, so another device needs none typed (`/v1/setup`). It is stored encrypted with a key derived from `AQMONEY_AUTH_SECRET`, so the database alone does not reveal it. Anyone with both the database and the secret can read it. A new secret makes saved setups read as empty. The app's settings a user syncs between devices (`/v1/preferences`) are stored as they are. Only OAuth tokens of an app listed in `AQMONEY_WEB_ORIGINS` may reach either.

## Run it locally

```sh
cp apps/server/.env.example apps/server/.env   # set AQMONEY_AUTH_SECRET
vp run @aqmoney/server#dev                     # restarts on change
vp run @aqmoney/server#start                   # no watcher
```

Both read `apps/server/.env`. Run another command from `apps/server` the same way:

```sh
node --env-file-if-exists=.env src/bin.ts rates fetch
node --env-file-if-exists=.env src/bin.ts --help
```

`GET /health` answers `ok` once the database is migrated.

The API reference is at `/docs` (`/` redirects there), and its OpenAPI document at `/openapi.json`. Both come from `apps/server/src/docs/Api.ts`: when a route of ours changes, change it there too.

## Run it in a container

Build from the repository root. The build needs the workspace's lockfile, catalog and patches, which live there.

```sh
docker build -f apps/server/Dockerfile -t aqmoney-server .
docker run -d --name aqmoney-server --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v aqmoney:/data \
  -e AQMONEY_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e AQMONEY_PUBLIC_URL=https://api.example.com \
  -e AQMONEY_WEB_ORIGINS=https://money.example.com \
  aqmoney-server
```

The image listens on `0.0.0.0:8080` and keeps the database at `/data/aqmoney.db`, on the volume. It runs as the `node` user. Put TLS in front of it with a reverse proxy and set `AQMONEY_PUBLIC_URL` to the address the proxy serves.

Keep the secret somewhere that outlives the container, such as an env file passed with `--env-file`. The command above makes a new one each time it is run.

The image's health check calls `/health` on `AQMONEY_PORT`. Change the port with that variable, not with `--port`, or the check will fail.

The image runs `aqmoney-server serve`. Anything after the image name replaces `serve`, and `aqmoney-server` is on the path inside the container:

```sh
docker run --rm aqmoney-server --help
docker exec aqmoney-server aqmoney-server rates fetch
```

`docker stop` ends the server cleanly. It exits with code 130.

## Create the first user and a token

A user's main currency needs an exchange rate before they can be created; the ruble always has one. `serve` fetches rates when it starts, unless `AQMONEY_RATES_EVERY` is `0`. To fetch them now:

```sh
docker exec aqmoney-server aqmoney-server rates fetch
```

It prints how many currencies it stored. It exits with an error if one of the two sources did not answer, after storing what the other one gave.

Create the user. The password is never a flag. It comes from `AQMONEY_PASSWORD`, else from a hidden prompt at a terminal, else from the first line of standard input:

```sh
docker exec -it aqmoney-server aqmoney-server user create \
  --email dana@example.com --name Dana --currency KZT --country KZ
```

```sh
printf '%s\n' "$PASSWORD" | docker exec -i aqmoney-server aqmoney-server user create \
  --email dana@example.com --name Dana --currency KZT
```

This is the same sign-up the sign-up page makes, with the same checks. A refusal names better-auth's code, such as `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`, `PASSWORD_TOO_SHORT` (under 10 characters), `VALIDATION_ERROR` (an unknown currency or country) or `CURRENCY_UNAVAILABLE` (no exchange rate yet).

There is no reset by email. Give a user a new password, read the same way, with `user password`. It ends their sessions and every app's access:

```sh
docker exec -it aqmoney-server aqmoney-server user password --email dana@example.com
```

Then make a bearer token for a client of the ZenMoney-compatible API:

```sh
TOKEN=$(docker exec aqmoney-server aqmoney-server token create --email dana@example.com)
curl -X POST https://api.example.com/v8/diff/ \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"currentClientTimestamp":0,"serverTimestamp":0}'
```

The token is printed once, alone on standard output; the note about its lifetime goes to standard error. It is a session of that user, like the one a sign-in makes. It expires 7 days after it was made. Using it moves that forward to 7 days from the use, at most once a day, so a client that syncs every week keeps its token and an idle one loses it. Each run makes a new token and leaves the earlier ones valid. There is no command to revoke one yet.

## Share an account

Several people can keep one account, each with their own login, as ZenMoney's family users do ([rules](../internals/shared-access.md)). The account's main user adds, re-passwords and removes the others in the app's Settings, under Members, or through `/v1/members` (in the API reference at `/docs`). A member signs in on the server's pages like anyone else. `user password` resets a member's password too. Removing a member deletes their login and asks what becomes of their personal accounts; what they entered stays.

Restoring a backup and importing from or syncing with ZenMoney are the main user's: a member's request gets `403 main_user_only`. A member's `/v1/export` holds what they see, without other users' personal accounts.

## Let a third-party app sign in

An app that signs in with ZenMoney's OAuth can do the same here: the authorization code flow with PKCE (S256) at `/oauth2/authorize/` and `/oauth2/token/`, described at `/.well-known/oauth-authorization-server`. The user signs in and agrees on a page of this server, and the app gets an access token for the ZenMoney-compatible API, good for 24 hours, and a refresh token.

Register the app. Run it with the same `AQMONEY_AUTH_SECRET` as `serve`:

```sh
docker exec aqmoney-server aqmoney-server client create \
  --name "My app" --redirect-uri https://app.example.com/callback
```

It prints `client_id` and `client_secret`. The secret is shown this once. Repeat `--redirect-uri` for more addresses; one must be https, or for an app on the user's machine http on a loopback address (any port then matches) or a scheme of its own. Add `--public` for an app that cannot keep a secret, such as one running in a browser or on a phone: it gets no secret and relies on PKCE. There is no command to list or remove clients yet.

An app may also name itself with the https URL of a client ID metadata document instead of being registered. The server fetches the document from public addresses only.

The pages are served at `AQMONEY_PUBLIC_URL`, and their forms are accepted from that origin only, so it must be the address a browser really uses.

## Connect an assistant

`/mcp` serves accounts, transactions, categories, merchants, scheduled payments, budgets and
goals. Add `https://api.example.com/mcp` as a remote MCP server in your assistant.

For an OAuth client that supports [Client ID Metadata Documents][mcp-auth], the client uses
the public HTTPS URL of its own JSON document as its `client_id`. The document names the
client, lists its callback URLs in `redirect_uris`, and sets `token_endpoint_auth_method` to
`none`. The client follows the endpoint's OAuth discovery, requests the `/mcp` resource, and
signs in with the authorization code flow and S256 PKCE. The server fetches the metadata from
public addresses only. If the client needs a pre-registered ID, the self-hosted server's
administrator can run `client create` as described above. A client that takes a header can
send `Authorization: Bearer` with a token made by `token create`.

Tool writes appear in the user's other apps on their next sync. Set `AQMONEY_PUBLIC_URL` to
the address clients use. Browser requests must come from that origin. Clients using the
2025 protocol revisions open an in-memory session and open a new one after a restart, which on
Cloudflare follows a few idle minutes.

[mcp-auth]: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization

## Receipts

`POST /parse_qr_code/` answers a receipt by the text of its QR code, as ZenMoney's API does. The server asks the fiscal operator itself, for receipts of `consumer.wofd.kz` and `consumer.kofd.kz`. A receipt of any other operator, Russian ones among them, is answered "not found". An app signed in to ZenMoney gets its receipts from ZenMoney and is not limited this way.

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

To restore, stop the server, replace `aqmoney.db` with the copy, delete `aqmoney.db-wal` and `aqmoney.db-shm`, and start it again with the same `AQMONEY_AUTH_SECRET`. The backup holds finance data and password hashes: store it as you would store those.

## Export one user's data

A person's own data, apart from the database, leaves as a backup file ([format](../internals/backup.md)). Their token (`aqmoney-server token create`, or the app's sign-in) is all it takes:

```sh
curl -H "Authorization: Bearer $TOKEN" https://api.example.com/v1/export -o aqmoney-backup.json
```

`POST /v1/import/backup` with that file as the JSON body writes it into a new account of the same or another server. The account must hold nothing but its starter data, as for an import from ZenMoney; a refused file leaves it untouched. The app's sign-up offers it after the first sign-in. Both routes are in the API reference at `/docs`.

## Upgrade

1. Back up the database.
2. Build the new image, or pull a published one: `ghcr.io/qaralabs/aqmoney-server:latest` is the last release, and `:x.y.z` a given one, the same version as the app it was released with. `:main` is every change to the server on `main` (`.github/workflows/build-server.yml`), also tagged with its commit.
3. Replace the container, keeping the volume and the secret: `docker rm -f aqmoney-server`, then the `docker run` above.

The server applies pending database migrations when it starts, before it answers `/health`. So does every other command. Before it applies any, it copies the database to `backups/` beside the file (`/data/backups` in the image) and keeps the last five copies. Migrations only go forward: to return to an older version, restore the copy taken before the upgrade. The copies are on the same disk, so they cover a bad migration and not a lost machine.
