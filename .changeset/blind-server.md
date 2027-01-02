---
"@aqmoney/server": minor
---

The server keeps nothing but accounts it cannot read. The ZenMoney-compatible API, the sign-in with an email and a password, the OAuth for other apps and the hosted `/mcp` are gone, and so are the commands and settings for them (`user`, `token`, `client`, `--public-url`). An account from before is moved in the app, which needs `AQMONEY_AUTH_SECRET` on the server only until then.
