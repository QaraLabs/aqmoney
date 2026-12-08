# AqMoney

Open-source personal finance web app and [ZenMoney](https://zenmoney.ru)-compatible server. Runs in
your browser with no analytics — connect ZenMoney, use an AqMoney server, or try the demo.

[Web app](https://aqmoney.app) · [Server](docs/operations/server.md) ·
[Self-hosting](docs/operations/deployment.md) · [Docs](docs/README.md)

<!-- The landing page's own screenshot (apps/web/public/landing), so the two never drift apart. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="AqMoney month overview with demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## Features

- **Overview & accounts** — multi-currency balances, monthly totals, and daily spending.
- **Transactions & receipts** — search, filter, edit, split, merge, and inspect scanned receipts.
- **Savings & net worth** — contributions, interest, currency impact, and trends over time.
- **Budgets & plans** — recurring plans and monthly or yearly category budgets.
- **Two-way sync** — syncs directly with ZenMoney or an AqMoney server, with optional bank sync via
  [ZenPlugins](https://github.com/zenmoney/ZenPlugins).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and PR guidelines. Small fixes are welcome; discuss
new features first.

## License

Licensed under [GPL-3.0](LICENSE). Not affiliated with ZenMoney — bank logos and category icons are
ZenMoney artwork, used with permission and not covered by the GPL.
