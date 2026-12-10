# Backup file

One JSON file holds a whole account. The web app writes it from its replica (Settings, Export) and
the server writes it for `GET /v1/export`; the server reads it for `POST /v1/import/backup`. Because
the layout is shared, a file made by either restores through the server, and a file made from a
ZenMoney session restores into a new AqMoney account.

```json
{
  "format": "aqmoney-backup",
  "version": 1,
  "exportedAt": "2026-12-01T00:00:00.000Z",
  "entities": {
    "instrument": [],
    "user": [],
    "account": [],
    "tag": [],
    "merchant": [],
    "reminder": [],
    "reminderMarker": [],
    "transaction": [],
    "budget": []
  }
}
```

- `entities` holds each entity's rows exactly as `/v8/diff/` sends them: ZenMoney's own shapes, unknown
  fields kept. Nothing is converted, so amounts and dates read as they do in ZenMoney.
- ZenMoney's two public dictionaries, `country` and `company`, are left out; every account has the
  same ones. `instrument` stays, because a row names its currency by an instrument id that means
  something only with it.
- Restoring matches currencies by code, never by id, so the file moves between servers whose
  instrument ids differ. A code the target does not have refuses the whole file.
- `version` changes when this layout does. A reader refuses a version it does not know.
- A restore goes through the sync engine like an import from ZenMoney: every object passes a client's
  rules, and a refusal undoes the whole file. It needs a new account, and links the account to nothing.
- Deleted rows are not written.
