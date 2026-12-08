# AqMoney

An open-source web client for [ZenMoney](https://zenmoney.ru).

AqMoney runs in your browser and talks to the ZenMoney API directly, with no analytics. You can
also keep your data on the AqMoney server instead of ZenMoney, and import an existing ZenMoney
account into it.

[Web app](https://aqmoney.app) · [Self-hosting](docs/operations/deployment.md) ·
[Server](docs/operations/server.md) · [Docs](docs/README.md) · [Issues](https://github.com/QaraLabs/aqmoney/issues)

<!-- The landing page's own screenshot (apps/web/public/landing), so the two never drift apart. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="AqMoney month overview with demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## What it does

- **Accounts and overview** — balances across accounts and currencies, monthly totals, and daily
  spending.
- **Transactions and receipts** — search, filter, edit, split, merge, and view items from scanned
  fiscal receipts.
- **Savings and trends** — track contributions, interest, exchange-rate changes, and net worth over
  time.
- **Plans and budgets** — manage recurring plans and monthly or yearly category budgets.
- **Two-way sync** — reads from and writes back to the ZenMoney API, or an AqMoney server that
  speaks the same protocol, directly from the browser.

You can try it with synthetic demo data from the landing page before connecting a ZenMoney account.

## Known limitations

ZenMoney's receipt endpoint does not allow browser requests directly, so loading a receipt forwards
your token and the receipt QR text through the app's server without storing or logging either.
With an AqMoney server the app asks the server itself.

On an AqMoney server your data is stored on that server. Importing from ZenMoney sends your
ZenMoney token to the AqMoney server once, for the import; the server does not keep it.

An account kept on an AqMoney server can also stay level with the ZenMoney account it was copied
from. **Sync with ZenMoney** in Settings sends your ZenMoney token to the AqMoney server for that
one request, after showing what it would change. **Also write to ZenMoney**, off by default, keeps
your ZenMoney token in this browser and sends every change to ZenMoney as well as to the AqMoney
server, directly from the browser. While it is on, changes made in ZenMoney come here too: every few
minutes the app runs Sync with ZenMoney with that token, and only asks first when ZenMoney deleted
something. Turning it off or signing out deletes the token.

## Contributing

We have limited review capacity. Small, focused fixes are the most likely to be merged. Features
need an approved discussion first.

- [CONTRIBUTING.md](CONTRIBUTING.md) — development setup and PR workflow
- [AGENTS.md](AGENTS.md) — codebase conventions
- [DESIGN.md](DESIGN.md) — design system
- [docs/](docs/README.md) — internals and operations docs

## Related projects

Other third-party ZenMoney clients worth checking out, both of which inspired AqMoney:

- [Zerro](https://zerro.app) ([source](https://github.com/ardov/zerro)) — open-source envelope
  budgeting client
- [Budgera](https://budgera.com) — web client for ZenMoney

## License

Source code is licensed under the [GNU General Public License v3.0](LICENSE). It was MIT up to
version 1.8.0; the change lets the server run bank plugins from
[ZenPlugins](https://github.com/zenmoney/ZenPlugins), which are GPL-3.0.

Bank logos and category icons are ZenMoney artwork, used with permission and not covered by the
GPL.
