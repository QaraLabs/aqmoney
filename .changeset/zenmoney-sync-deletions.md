---
"@aqmoney/server": patch
---

Sync with ZenMoney now deletes there a transaction deleted here before any sync saw it, so ZenMoney and apps that read it show the same balances.
