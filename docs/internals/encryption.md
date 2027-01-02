# Encryption

An AqMoney account is open only on its reader's devices. The rules that keep balances, categories and plans right run there (`packages/engine`), and the server keeps sealed entries in order. It has no key, no email, no name and no password, and no code that could read an entry. This note holds what the formats and the order of steps must keep to.

Only symmetric cryptography is used from device to device: HKDF-SHA-256, AES-256-GCM and SHA-256. A quantum computer breaks public-key cryptography, and there is none here to break.

## Keys

```
account key    160 random bits, made on the first device. The reader sees nine groups of four characters.
  "account id"    16 bytes  names the login at the server
  "account auth"  32 bytes  the login's secret; the server keeps its SHA-256
  "keyring"       seals the keyring: the vault's id, its key and epoch
  "records"       seals what the person's devices share beside the account
vault key      256 random bits, one for each epoch of an account
  "entries"       seals the entries of that epoch
passkey secret 256 bits that a passkey of the reader makes, if they added one
  "passkey id"    16 bytes  names the passkey at the server
  "passkey auth"  32 bytes  its secret there; the server keeps its SHA-256
  "passkey"       seals the account key
```

Every arrow is an HKDF with the purpose in its `info`, so no key seals two kinds of thing. A request carries `Bearer <id>.<secret>`. An app never sends the account key itself but sealed by a passkey. The `<secret>` is the same at every server, for an account may move to another address: whoever runs a server that a reader gives the key of an account elsewhere could delete that account, and still open nothing of it.

There is nothing to guess: the account key is random, so a copy of the database gives an attacker nothing to try passwords against. Even a quantum computer would need 2^80 steps, one after another, to try every account key. There is also nothing to reset. Someone who loses the account key, every passkey and every signed-in device loses the account.

The reader rarely meets the key. A passkey signs them in, and the key is the spare way: a picture the app offers to save, whose QR code is a link to the web app with the key after the `#`. A browser sends that part to no server, and the app takes it out of the address at once.

## Passkeys

A passkey is another way to the account key, for a browser that does not have it. Out of one salt its PRF extension makes the same 32 bytes each time, where the passkey is kept and once the reader is verified there, and our server never hears of them. It keeps the account key sealed by them, and gives it to whoever signs with what else is derived from them, which opens nothing but this.

- **No server checks the passkey's signature.** The secret is what signs in, so the public-key part of WebAuthn proves nothing here and breaking it gains nothing.
- **The salt is the same everywhere** (`connect/passkey.ts` in core). Another one would end every passkey there is.
- **The same passkey opens the app** on the device where it was made or signed in (below), so the reader is asked once. Taking it from the account leaves that as it is, and the browser is not told that it is gone: a device might have no other way in. Only when the account is deleted is it told.
- **A new account key ends every passkey** of the login, in the same transaction: whoever had the old key may have added one of their own.
- **It trusts more than the key does**: the reader's password manager, which may use the passkey in its maker's cloud, every place that syncs to, and the browser's own way of speaking to a phone or a security key, which uses public-key cryptography.
- **The phone app cannot use one.** Apple gives passkeys of a website only to an app whose developer pays for that, and ours is built by its readers. It scans the key's QR code, and lists and removes the passkeys.

## Sealing

`seal(key, data, context)` in `vault/seal.ts`:

1. Raw DEFLATE, then a length and zeros up to a Padmé size of at least 1 KiB, so a size shows only its order of magnitude.
2. AES-256-GCM with a random 96-bit nonce.
3. The associated data is the JSON text of `["aqmoney/1", ...context]`: what the thing is, and every id and number that places it. A sealed thing opens only in its own place, so the server cannot swap two of them.

The output starts with a format byte. `seal.test.ts` holds a sealed entry made once: a change that cannot open it breaks every account.

Browsers, Workers and Node have these primitives built in. The phone sets its own with `setPrimitives`, for Hermes has neither WebCrypto nor compression streams.

## Entries

A vault is a list of entries numbered from 1. An entry holds what one transaction did: documents written, documents removed, and tombstones. It can also be a full copy, which stands for everything before it.

- **Appending** works only on the last entry a device has seen. If another device was first, the server answers `behind`; the device undoes its change, reads what it missed and runs the change again on the newer state. So a change always sees the whole account, and two devices cannot undo each other's balances.
- **The chain.** Entry n is bound to the digest of all before it: `digest(n) = SHA-256(digest(n-1), SHA-256(entry n))`. A device refuses an entry that does not follow its own digest, a gap, and a history shorter than the one it has seen.
- **A full copy** takes the place of a long list. The device that writes it adds it as the next entry, and the server then deletes the earlier ones. A copy names the digests of the last thousand entries it stands for, so a device that was away can still tell that what it has seen is among them.
- **One at a time.** A transaction, a look for others' entries, a full copy and a change of keys each hold the book's `turn`. So does whoever reads what changed: what an open transaction wrote may still be undone.
- **A lost answer.** When an append fails, the device looks whether its entry is there before it undoes the change, so one change does not go in twice.
- **The store knows what was written.** `sync/Documents.ts` records each document a transaction touched. Do not derive an entry from `changed`: some writes keep it on purpose.

What a server can still do is hold new entries back, and show an old state to a device that has seen nothing yet.

## Times

The newer of two edits to a document wins, so the devices need one clock. The server sends its time with the entries, and the engine runs on the device's clock set by it.

## Sharing

The owner makes a login for someone out of a fresh account key and gives them that key, outside the server. Their app opens the account with it and puts a key of its own in its place at once, so the owner does not keep it; a try that failed is made again each time the app opens. Both remember one secret derived from the first key, the link. To take someone's access away the owner starts a new epoch: a full copy under a new vault key, sealed by the link of each person who stays. The others lose their logins in the same request.

Who has a login, whose link the owner keeps and who is in the documents must agree, whichever of a person's devices acts. So each of these is one request that the server takes whole or answers with `behind`, and then the device starts over from what it reads:

- A keyring names the digest of the sealed one it was made from. An invitation carries the owner's keyring with the new link in it, and the number of the last entry the owner has seen, for a later one may have removed that person.
- A removal is what the new epoch's full copy says, not an entry before it.
- A new account key comes with all that the login keeps, sealed again over the versions it was read at. A token deleted meanwhile does not come back.
- What takes a step back, such as a move that failed or synced settings that are cleared, deletes an account only while its last entry is the one the device saw.

A login may only keep a key of the account's current epoch. Without this rule, a member who takes one key while the owner hands over the next would be left without it. On a device, a new key takes the old one's place only together with the first entry it opens, so what is stored always opens.

An account can hide one person's personal accounts from the others. That is a rule of the engine, not a key: everyone who shares the account could read all of it.

## Changing keys

Once the server has taken a new account key the old one opens nothing, and a page can close at any moment. So a key is on the device before anything depends on it:

- **Replacing the key** first stores the new one beside the old one, then asks the server. If only the answer was lost, the old key is refused at the next sync, and the app goes on with the stored one. It asks the server first whether that one opens the account, for the request may have been lost as well.
- **Moving an account** from before it was encrypted makes a new account, compares it with the old one on a second opening, and stores its key. Only then is the old account deleted. A move that stops halfway leaves the old account as it was, and the next one starts anew with another key.

## On a device

What an app keeps on a device is sealed by the app's lock (`packages/core/src/shared/lock`), whatever the reader signed in to.

```
device key     256 random bits
  "device"        seals every record the app keeps
  sealed by       "biometrics" of a secret that a face, a finger or the device's PIN gives back: the PRF output of a
                  passkey in a browser, the account's or one for this device alone, or a Keychain item on the phone
  or by           a password for this device, stretched with scrypt (64 MB a guess; PBKDF2 on the phone), or by both
```

- **Two records stay readable**: `lock`, the sealed key, and `owner`, the sign-in's random id, which a write checks in its own transaction.
- **Nothing is stored before there is a lock.** A new sign-in waits in memory until the reader has chosen what opens the app (`unprotected`).
- **Tabs never share the key.** They tell each other that the app is in use, and that the reader locked it.
- **Locking closes the session**, and in a browser loads the page anew, so that nothing of the data stays in its memory. So an update never reloads a page with the data open.
- **What opens the app is not the account's.** Changing it seals the same device key again. Losing it costs this device's copy and what was not sent, never the account.

## Assistants

An AI assistant works on an account through the server, so it sends the account key (`apps/server/src/mcp/http.ts`, [guide](../operations/assistants.md)). This is the one place where a key is outside the reader's devices, and only a reader who connected an assistant has theirs there. The route opens the account as an app does, over the server's own routes, for one request, and lets go of it. On Cloudflare it has a Durable Object for each login, so the one with everyone's entries never sees a key.

Whoever runs the server could change that code to keep what passes through it. So the promise that the server cannot read an account is for accounts with no assistant.

## On the server

`apps/server/src/vaults` keeps the entries in rows of at most 1 MiB, and everything one request changes is one database transaction. Entries travel as binary frames (`vault/frames.ts`), for Base64 in JSON takes several times the memory. Deleting the owner's login deletes the whole account by cascade; a new table about an account must cascade too.
