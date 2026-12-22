# Running the AqMoney server

`@aqmoney/server` (`apps/server`) is a ZenMoney-compatible API on Node 24. It is one process and one SQLite file. The web app can keep its data there. Ours runs at `https://api.aqmoney.app`, from the image CI publishes; this page covers running it yourself.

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

These are read from the environment only. The first three are secrets, which must never show in the process list:

- `AQMONEY_AUTH_SECRET` is required by every command. It signs sessions and encrypts the secrets of OAuth clients. Generate one with `openssl rand -base64 32` and keep it: a new secret signs every browser out and makes every OAuth client's secret wrong.
- `AQMONEY_PASSWORD` is the password of the user that `user create` makes. It is optional; see below.
- `AQMONEY_BANKS_KEY` seals what bank sync stores: the bank logins and passwords, and the sessions the plugins keep. It is 32 bytes in base64 or hex; generate one with `openssl rand -base64 32`. Without it the server runs and no bank can be connected. Keep it apart from the database and its backups: together they open every user's bank credentials. A lost or changed key makes every connection unreadable; delete them and connect again.
- `AQMONEY_ZENPLUGINS` is the ZenPlugins checkout that bank sync and receipts run. It defaults to `contrib/ZenPlugins` of this repository, which is where the image has it.

The other commands (`user create`, `token create`, `client create`, `rates fetch`, `bank ...`) take `--db` and nothing else from the table. They open the same file as `serve`, and are safe to run while it is running.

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

Bank sync and receipts need ZenMoney's plugins, which are a submodule, and what the plugins import:

```sh
git submodule update --init --depth 1 contrib/ZenPlugins
cd contrib/ZenPlugins
npx yarn@1.22.22 install --frozen-lockfile --production --ignore-scripts
```

ZenPlugins is GPL-3.0. `--ignore-scripts` keeps the install from running its packages' scripts. Update the plugins by moving the submodule to a newer commit and installing again; `bank plugins --check` then shows which still load.

## Run it in a container

Build from the repository root. The build needs the workspace's lockfile, catalog and patches, which live there, and the ZenPlugins submodule checked out.

```sh
git submodule update --init --depth 1 contrib/ZenPlugins
docker build -f apps/server/Dockerfile -t aqmoney-server .
docker run -d --name aqmoney-server --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v aqmoney:/data \
  -e AQMONEY_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e AQMONEY_BANKS_KEY="$(openssl rand -base64 32)" \
  -e AQMONEY_PUBLIC_URL=https://api.example.com \
  -e AQMONEY_WEB_ORIGINS=https://money.example.com \
  aqmoney-server
```

The image listens on `0.0.0.0:8080` and keeps the database at `/data/aqmoney.db`, on the volume. It runs as the `node` user. Put TLS in front of it with a reverse proxy and set `AQMONEY_PUBLIC_URL` to the address the proxy serves.

Keep the secret and the key somewhere that outlives the container, such as an env file passed with `--env-file`. The command above makes new ones each time it is run. Leave `AQMONEY_BANKS_KEY` out to run without bank sync.

The image holds ZenPlugins and the packages its plugins import at `/app/contrib/ZenPlugins`. To run newer plugins, build the image again from a newer submodule commit.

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

Bank connections, restoring a backup and importing from or syncing with ZenMoney are the main user's: a member's request gets `403 main_user_only`. A member's `/v1/export` holds what they see, without other users' personal accounts.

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
2025 protocol revisions open an in-memory session and reconnect after a restart.

[mcp-auth]: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization

## Connect a bank

A user's accounts and transactions can come from their bank through one of ZenMoney's open-source plugins ([ZenPlugins](https://github.com/zenmoney/ZenPlugins)). The server runs the plugin, which signs in to the bank as the user would, and imports what it returns. Other apps see the result at their next sync. It needs `AQMONEY_BANKS_KEY`.

A plugin is code from a third party that is given a bank login and password. The server runs each one in a separate process that cannot read or write files, cannot start programs, and gets none of the server's secrets or its database. It can still reach any address on the network; that is how it reaches the bank. Read a plugin before trusting it with a bank account.

List the plugins with the settings each requires:

```sh
docker exec aqmoney-server aqmoney-server bank plugins
docker exec aqmoney-server aqmoney-server bank plugins --check
```

`--check` loads every plugin without running it and prints `ok` or why it failed. A few need a browser inside ZenMoney's app and do not load here.

Connect a bank for a user. A setting is a `--pref key=value`. A password is never a flag: it is asked for at a terminal without echo, or read from standard input, one line per value in the order they are asked. Required settings that are not given are asked for the same way:

```sh
docker exec -it aqmoney-server aqmoney-server bank connect \
  --email dana@example.com --plugin kaspi --pref startDate=2026-01-01
```

It prints the connection's id. Nothing has reached the bank yet. Sync it; what the bank asks for, such as an SMS code, is asked at the terminal:

```sh
docker exec -it aqmoney-server aqmoney-server bank sync --email dana@example.com --id <id>
docker exec aqmoney-server aqmoney-server bank list --email dana@example.com
docker exec aqmoney-server aqmoney-server bank delete --email dana@example.com --id <id>
```

An income and an expense of one amount and day on two accounts become a transfer when a bank called either one a transfer.

`sync` prints how many accounts and transactions were new, matched, updated or skipped. Run it again whenever the bank has news, or turn on the daily sync (`PATCH` below, or the app's Settings, Banks). The server turns it off for a connection that asks a question or refuses its settings. The first sync reads from the plugin's `startDate` setting, or a year back; later ones read from 14 days before the last. `delete` removes the connection and its credentials and leaves what was imported.

An app does the same over HTTP with the user's bearer token, from an origin in `AQMONEY_WEB_ORIGINS` if it is a browser:

| Request                               | Answer                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /v1/banks/plugins`               | The plugins, each with its settings form.                                     |
| `POST /v1/banks/connections`          | Body `{plugin, preferences}`. 201 with the connection.                        |
| `GET /v1/banks/connections`           | The user's connections: id, plugin, the names of its settings, the last sync. |
| `PATCH /v1/banks/connections/:id`     | Body `{auto}`: sync daily or not. 204.                                        |
| `DELETE /v1/banks/connections/:id`    | 204.                                                                          |
| `POST /v1/banks/connections/:id/sync` | Starts a sync. 202 with its job.                                              |
| `GET /v1/banks/jobs/:id`              | The job: `running`, `input`, `done` or `failed`. Poll it.                     |
| `POST /v1/banks/jobs/:id/input`       | Body `{promptId, value}`: the answer to the job's `prompt`. 204.              |

Some banks, most Kazakh ones among them, import from PDF statements instead of signing in. Their prompt has `inputType` `files` and is answered with a JSON list of the files in base64 (16 MB in all); `bank sync` asks for the paths. The server does not keep the files.

A job in the state `input` shows a `prompt` with an `id` and the bank's question; it waits five minutes for the answer. A finished job has a `summary` or an `error` with the plugin's own message, and `fatal: true` when the settings are wrong. Errors are `{"error": code}`: `not_configured` (503) without the key, `busy` (409) while the connection is syncing, `invalid_preferences` (400) with the setting's `key`. No answer ever holds a setting's value.

Jobs are kept in memory. A restart stops the syncs that were running; nothing of a stopped sync is imported, and it can be started again. A sync is stopped after 15 minutes.

The log names a failed connection and the kind of failure. It never holds a credential, a question of the bank, an amount or an address.

## Receipts

`POST /parse_qr_code/` answers a receipt by the text of its QR code, as ZenMoney's API does. The receipt is fetched from the fiscal operator by ZenPlugins' receipt fetchers, run the same way as a bank plugin. It needs the ZenPlugins checkout and no key. Without the checkout every code is answered "not found".

## Back up the database

All state is the SQLite file. It runs in WAL mode, so recent writes sit in `aqmoney.db-wal` beside it. Do not copy `aqmoney.db` alone from a running server.

Take a consistent copy while the server runs, then move it off the volume:

```sh
docker exec aqmoney-server node -e \
  "new (require('node:sqlite').DatabaseSync)('/data/aqmoney.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker cp aqmoney-server:/data/backup.db ./aqmoney-$(date +%F).db
docker exec aqmoney-server rm /data/backup.db
```

`VACUUM INTO` refuses to overwrite a file, so remove the copy after taking it. Outside a container, `sqlite3 data/aqmoney.db ".backup backup.db"` does the same.

To restore, stop the server, replace `aqmoney.db` with the copy, delete `aqmoney.db-wal` and `aqmoney.db-shm`, and start it again with the same `AQMONEY_AUTH_SECRET`. The backup holds finance data, password hashes and the sealed bank credentials: store it as you would store those, and never beside `AQMONEY_BANKS_KEY`. A restored database needs the key its connections were made with.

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
