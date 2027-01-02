# Using AI assistants with AqMoney

`aqmoney-mcp` is a local MCP server over stdio. It gives an AI assistant the tools to read and update an AqMoney account: accounts, transactions, categories, schedules, budgets, reports, and goals.

## Why it runs on your computer

An AqMoney account is end-to-end encrypted. The server stores only sealed entries and has no key, so it cannot run the tools. The MCP server runs on your computer, where the account key is, decrypts the account in memory, and sends only sealed entries back to the server.

## Privacy and access

An assistant connected to `aqmoney-mcp` can read and change everything in the account. Anything it reads is sent to its model provider as part of the conversation. Connect it only to assistants and providers you trust with your financial history.

## Get the program

Download `aqmoney-mcp.mjs` from the [latest release](https://github.com/QaraLabs/aqmoney/releases/latest). It is one file that needs nothing else but Node 22.18 or later. Keep it anywhere on your computer.

Or build it from the repository root, which writes it to `packages/mcp/dist/aqmoney-mcp.mjs`:

```sh
vp run @aqmoney/mcp#build
```

## Configuration

The program reads three environment variables:

- `AQMONEY_KEY` — your account key (nine groups of four characters).
- `AQMONEY_KEY_FILE` — path to a file containing the account key. Used when `AQMONEY_KEY` is unset. The program refuses a file that other users can read (`chmod 600`).
- `AQMONEY_SERVER` — server URL. Defaults to `https://api.aqmoney.app`.

Run `node /path/to/aqmoney-mcp.mjs --help` for usage and `--version` for the version.

## Keep the key out of assistant configs

Prefer one of these over pasting `AQMONEY_KEY` into a config file.

### Key file

Create a private directory and write the key from stdin without echoing it or placing it in shell history:

```sh
mkdir -m 700 -p ~/.config/aqmoney
(umask 077; printf 'Account key: '; IFS= read -rs key; printf '\n'; printf '%s\n' "$key" > ~/.config/aqmoney/key)
```

If `~/.config/aqmoney` already existed, check its permissions with `chmod 700 ~/.config/aqmoney`. Pass the file path in `AQMONEY_KEY_FILE`.

### macOS Keychain

Store the key in Keychain:

```sh
security add-generic-password -s aqmoney -a default -w
```

Then start `aqmoney-mcp` through a one-line shell command that reads the key into the environment:

```sh
sh -c 'AQMONEY_KEY=$(security find-generic-password -s aqmoney -a default -w) exec node /path/to/aqmoney-mcp.mjs'
```

## Connect an assistant

Replace `/path/to/aqmoney-mcp.mjs` with the path to the file. Add `AQMONEY_SERVER` if you use your own server.

### Claude Code

With a key file:

```sh
claude mcp add aqmoney -e AQMONEY_KEY_FILE="$HOME/.config/aqmoney/key" -- node /path/to/aqmoney-mcp.mjs
```

Or with macOS Keychain:

```sh
claude mcp add aqmoney -- sh -c 'AQMONEY_KEY=$(security find-generic-password -s aqmoney -a default -w) exec node /path/to/aqmoney-mcp.mjs'
```

### Claude Desktop

Add to `claude_desktop_config.json` (with a key file):

```json
{
  "mcpServers": {
    "aqmoney": {
      "command": "node",
      "args": ["/path/to/aqmoney-mcp.mjs"],
      "env": {
        "AQMONEY_KEY_FILE": "/Users/you/.config/aqmoney/key"
      }
    }
  }
}
```

Or with macOS Keychain:

```json
{
  "mcpServers": {
    "aqmoney": {
      "command": "sh",
      "args": [
        "-c",
        "AQMONEY_KEY=$(security find-generic-password -s aqmoney -a default -w) exec node /path/to/aqmoney-mcp.mjs"
      ]
    }
  }
}
```

### Codex

With a key file:

```sh
codex mcp add aqmoney --env AQMONEY_KEY_FILE="$HOME/.config/aqmoney/key" -- node /path/to/aqmoney-mcp.mjs
```

Or in `~/.codex/config.toml` with macOS Keychain:

```toml
[mcp_servers.aqmoney]
command = "sh"
args = [
  "-c",
  "AQMONEY_KEY=$(security find-generic-password -s aqmoney -a default -w) exec node /path/to/aqmoney-mcp.mjs",
]
```
