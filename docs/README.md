# AqMoney docs

Start with [`CONTRIBUTING.md`](../CONTRIBUTING.md) for development setup and PR workflow,
[`AGENTS.md`](../AGENTS.md) for codebase conventions, and [`DESIGN.md`](../DESIGN.md) for the
design system. What is kept about a person, and who sees it, is in [`PRIVACY.md`](../PRIVACY.md).

Internal docs capture architectural decisions, cross-cutting constraints, and conventions that
reading a single source file does not show. Most code changes do not need a doc update; see
[Documentation](../AGENTS.md#documentation) before adding or editing pages.

## Internals

- [Core](./internals/core.md) — what the apps share, and what each device provides
- [Encryption](./internals/encryption.md) — keys, sealed entries, and what the server may never see
- [iPhone app](./internals/mobile.md) — what runs where, storage, forms, and how to build it
- [Web UI](./internals/web-ui.md) — UI primitives, styling, compound slots, focus, and `/ui-kit`
- [Installable app and offline](./internals/pwa.md) — the service worker, what it caches, the update flow
- [Backup file](./internals/backup.md) — the account export both the app and the server write, and how it restores
- [Shared access](./internals/shared-access.md) — several users on one account: who sees and changes what, and how that matches ZenMoney

## Operations

- [Assistants](./operations/assistants.md) — connecting Claude Code, Claude Desktop and Codex to an encrypted account over local stdio MCP
- [Deployment](./operations/deployment.md) — self-hosting on Cloudflare Workers and CI previews
- [Server](./operations/server.md) — running the AqMoney server: configuration, the container,
  users and tokens, backups, upgrades
