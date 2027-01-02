# AqMoney

Open-source personal finance app for the web and iPhone. It works with [ZenMoney](https://zenmoney.ru), or keeps
your money end-to-end encrypted on an AqMoney server, ours or your own. No ads and no analytics.

[Web app](https://aqmoney.app) · [iPhone app](docs/internals/mobile.md#running-it) ·
[Server](docs/operations/server.md) · [Self-hosting](docs/operations/deployment.md) ·
[Privacy](PRIVACY.md) · [Docs](docs/README.md)

<!-- Taken from the demo by scripts/capture-screenshots.ts. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="AqMoney month overview with demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## Features

- **Overview & accounts** — multi-currency balances, monthly totals, and daily spending. Accounts come from
  ZenMoney or are added by hand: cards, cash, deposits, and loans.
- **Transactions & receipts** — search, filter, edit, split, merge, and scan receipts.
- **Net worth & savings** — contributions, interest, currency impact, and loans paid off.
- **Projections** (experimental) — where your money is heading, and how long it would last.
- **Subscriptions** (experimental) — confirm recurring payments, see price changes and watch for charges after cancellation.
- **Events** (experimental) — group purchases and refunds by event, track a budget and exclude events from the reports.
- **Breakdown** — a cash flow diagram, spending by category or payee, and what changed.
- **Budget** — monthly or yearly category limits, and what is safe to spend. One press covers what was
  overspent, another closes what is left of the month.
- **Insights** — on a phone: net worth, how long your money would last without income, and what changed.
- **Schedule** — recurring plans, a payment calendar, and what was missed.
- **Two-way sync** — syncs directly with ZenMoney or an AqMoney server, including
  shared accounts on AqMoney.
- **On a phone** — a layout of its own, with a glass bar, sheets, and a keypad. A wide screen can have the same
  glass look (experimental).
- **iPhone app** — the same budget, insights, and experimental screens in a native app, and payments recorded
  through Shortcuts. It is not in the App Store: [build it yourself](docs/internals/mobile.md#running-it).
- **Installable & offline** — changes made without a connection are sent when it returns.
- **Yours to arrange** — reorder the menu and page blocks, and sync settings between devices through
  an AqMoney server. In English, Russian, and Kazakh.
- **Your data** — CSV export and a full [backup file](docs/internals/backup.md).
- **End-to-end encrypted** — an AqMoney account is encrypted on your devices with a key only you have, so its server
  cannot read it ([how it works](docs/internals/encryption.md)).
- **One touch** — Face ID, Touch ID or Windows Hello signs you in on the web and opens the app, which is locked and
  keeps your data there encrypted. There is no password to make up.
- **Shared accounts & local AI assistant** — accounts
  [shared by several people](docs/internals/shared-access.md) via invitation keys, and a local
  [MCP server](docs/operations/assistants.md) (`aqmoney-mcp`) for AI assistants.

## Privacy

There are no ads and no analytics. On your device the app is locked and your data is encrypted.
Signed in with ZenMoney, your finances are on your device and in ZenMoney, not with us. With an
account on our server, your finances and synced settings are end-to-end encrypted with your account
key so whoever runs the server cannot read them, and you can delete your account yourself in
Settings.

[PRIVACY.md](PRIVACY.md) says what is kept, who sees it, and how to opt out or erase it, in English,
[Russian](PRIVACY.md#русский) and [Kazakh](PRIVACY.md#қазақша).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and PR guidelines. Small fixes are welcome; discuss
new features first.

## License

Licensed under [GPL-3.0](LICENSE). Not affiliated with ZenMoney — bank logos are ZenMoney artwork,
used with permission and not covered by the GPL.
