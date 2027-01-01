# AqMoney

Open-source personal finance web app and [ZenMoney](https://zenmoney.ru)-compatible server. Runs in
your browser with no analytics — connect ZenMoney, use an AqMoney server, or try the demo.

[Web app](https://aqmoney.app) · [Server](docs/operations/server.md) ·
[Self-hosting](docs/operations/deployment.md) · [Docs](docs/README.md)

<!-- Taken from the demo by scripts/capture-screenshots.ts. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="AqMoney month overview with demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## Features

- **Overview & accounts** — multi-currency balances, monthly totals, and daily spending.
- **Transactions & receipts** — search, filter, edit, split, merge, and scan receipts.
- **Net worth & savings** — contributions, interest, currency impact, and loans paid off.
- **Projections** (experimental) — where your money is heading, and how long it would last.
- **Subscriptions** (experimental) — confirm recurring payments, see price changes and watch for charges after cancellation.
- **Events** (experimental) — group purchases and refunds by event, track a budget and exclude events from the reports.
- **Breakdown** — a cash flow diagram, spending by category or payee, and what changed.
- **Budget** — monthly or yearly category limits, and what is safe to spend.
- **Schedule** — recurring plans, a payment calendar, and what was missed.
- **Two-way sync** — syncs directly with ZenMoney or an AqMoney server, including
  shared accounts on AqMoney.
- **Installable & offline** — changes made without a connection are sent when it returns.
- **Yours to arrange** — reorder the menu and page blocks, and sync settings between devices through
  an AqMoney server. In English, Russian, and Kazakh.
- **Your data** — CSV export and a full [backup file](docs/internals/backup.md).
- **Server extras** — accounts [shared by several people](docs/internals/shared-access.md) and an
  [MCP endpoint](docs/operations/server.md#connect-an-assistant) for AI assistants.

## Privacy

There are no ads and no analytics. Signed in with ZenMoney, your finances are on your device and in
ZenMoney, not with us. With an account on our server they are in its database: whoever runs the server
can read them, and there is no button to delete the account yet.

[PRIVACY.md](PRIVACY.md) says what is kept, who sees it, and how to opt out or erase it. It is also in
[Russian](PRIVACY.ru.md) and [Kazakh](PRIVACY.kk.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and PR guidelines. Small fixes are welcome; discuss
new features first.

## License

Licensed under [GPL-3.0](LICENSE). Not affiliated with ZenMoney — bank logos are ZenMoney artwork,
used with permission and not covered by the GPL.
