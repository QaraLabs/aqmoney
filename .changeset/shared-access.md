---
"@aqmoney/web": minor
"@aqmoney/server": minor
---

Several people can now share one AqMoney account, like ZenMoney's family users. The main user adds members in Settings → Members, each with their own login. An account can be made personal in its balance dialog, and then its transactions are hidden from everyone else, on the server too, so `/v8/diff/`, export and the MCP tools show a member only the general accounts and their own. Money can still be transferred into another member's personal account, and each transaction shows who entered it.
