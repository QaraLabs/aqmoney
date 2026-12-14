# @aqmoney/server

## 1.10.0

### Minor Changes

- b3834da: Settings → Export now also saves your accounts, categories and payees as CSV, and a full backup as one JSON file, made in your browser. A new AqMoney account can be restored from such a file right after signing up, and the server writes the same file at `GET /v1/export` and reads it at `POST /v1/import/backup`.
- c3046bf: The app and the server sign-in pages are now in Kazakh, and the tenge is named «казахстанский теңге» in Russian.
- bac166f: Several people can now share one AqMoney account, like ZenMoney's family users. The main user adds members in Settings → Members, each with their own login. An account can be made personal in its balance dialog, and then its transactions are hidden from everyone else, on the server too, so `/v8/diff/`, export and the MCP tools show a member only the general accounts and their own. Money can still be transferred into another member's personal account, and each transaction shows who entered it.

### Patch Changes

- 5cd6da6: A deleted or stopped plan's payments now disappear from the app, including ones removed through MCP. Sign out and in once to clear any already left behind.
- 50b9e22: Connect assistants over MCP 2026-07-28 with a cacheable tool catalog and smaller transaction pages.

## 1.9.0

No changes in this release.
