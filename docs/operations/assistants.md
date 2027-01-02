# Using AI assistants with AqMoney

An AI assistant can read an AqMoney account and write into it: accounts, transactions, categories, schedules, budgets, reports and goals. It speaks [MCP](https://modelcontextprotocol.io) to the server of the account, and opens the account with its key.

In the app, Settings, Account, **Connect an assistant** has all of it ready to copy: the address, the key and a command for Claude Code.

|         |                                                             |
| ------- | ----------------------------------------------------------- |
| Address | `https://api.aqmoney.app/mcp`, or `/mcp` of your own server |
| Header  | `Authorization: Bearer <account key>`                       |

The key may be copied as it is shown, with its dashes and with the address of your own server after it.

## Who sees what

An account is encrypted, and only its key opens it. An assistant sends the key with every request, so for as long as the server answers one it has the key and the account open in its memory. It stores and logs neither, and its database keeps the same sealed entries as before. If you connect no assistant, the server never has your key.

The assistant keeps the key in its settings, and what it reads goes to the company that runs it. Connect one that you trust with your finances. To disconnect them all at once, replace the key in Settings, Account: the old one opens nothing from then on.

## Claude

On the web, in the desktop app and on the phone: Customize, Connectors, Add custom connector. Enter the address, choose **API key** and paste the account key. Where the dialog has no API key, choose **No sign-in** and add a request header `authorization` with `Bearer ` and the key ([Claude's guide](https://claude.com/docs/connectors/custom/remote-mcp)).

Claude Code, for all your projects:

```sh
claude mcp add --transport http --scope user aqmoney https://api.aqmoney.app/mcp --header "Authorization: Bearer XXXX-XXXX-…"
```

## Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.aqmoney]
url = "https://api.aqmoney.app/mcp"
http_headers = { Authorization = "Bearer XXXX-XXXX-…" }
```

## Others

Any client that can send a header to an MCP server over HTTP works: look for "headers" in its settings for a remote server. ChatGPT's own app cannot be connected, for it takes no key.

## What it can do

[`packages/mcp/docs/tools.md`](../../packages/mcp/docs/tools.md) describes the tools.
