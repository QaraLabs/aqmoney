---
"@aqmoney/server": minor
"@aqmoney/web": minor
---

The AqMoney server now runs on Cloudflare too, and ours has moved there; `aqmoney-server worker` moves a database either way. Bank sync and importing statements are gone, with the connections and logins the server kept: transactions you already imported stay. An AqMoney account looks up receipts of the Kazakh operators WOFD and KOFD only.
