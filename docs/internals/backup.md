# Backup file

One JSON file holds a whole account. The apps write it from their copy of the data (Settings, Export and backup) and read it back on the device: into a new AqMoney account by the engine (`packages/engine/src/backup`), into a ZenMoney one by ZenMoney's own diff. So a file made from one restores into the other.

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
- Restoring matches currencies by code, never by id, for ZenMoney's ids are not ours. A code the target does not have refuses the whole file.
- `version` changes when this layout does. A reader refuses a version it does not know.
- An AqMoney account has to be new, and a refusal leaves it as it was.
- For a direct ZenMoney session, the browser writes through `/v8/diff/` in a new individual
  account. Existing categories, unused cash accounts, and the debt account are kept. The restore
  uses the target user for imported rows and does not create family logins. ZenMoney can accept
  part of a restore, so a failed upload does not guarantee that the target is empty.
- Deleted rows are not written.
