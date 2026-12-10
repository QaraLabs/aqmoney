---
"@aqmoney/web": minor
"@aqmoney/server": minor
---

Settings → Export now also saves your accounts, categories and payees as CSV, and a full backup as one JSON file, made in your browser. A new AqMoney account can be restored from such a file right after signing up, and the server writes the same file at `GET /v1/export` and reads it at `POST /v1/import/backup`.
