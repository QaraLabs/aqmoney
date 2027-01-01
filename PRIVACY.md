# Privacy

English · [Русский](PRIVACY.ru.md) · [Қазақша](PRIVACY.kk.md)

What AqMoney keeps, who can see it, and how to opt out or erase it. This is about the code in this repository and the two addresses we run: aqmoney.app, the app, and api.aqmoney.app, our server. Checked against both on 1 January 2027.

## In short

- The app has no ads, analytics, trackers or crash reports. Nobody buys or gets your data for marketing.
- **Signed in with ZenMoney**, your finances are on your device and in ZenMoney. We do not have them.
- **With an account on our server**, your finances are in our database. They are not end-to-end encrypted, so whoever runs the server can read them.
- **You cannot delete an account on our server by yourself yet.** See [what you can do](#opt-out-and-erase).

## On your device

The app keeps your sign-in, a copy of your data so that it opens without a connection, changes that are not sent yet, and your settings.

- In a browser all of it is unencrypted. Anyone who can open your browser profile can read it.
- On an iPhone the sign-in is in the Keychain, and the rest is in an encrypted file. Payments that Shortcuts hands over are kept there too, without the text of the notification.
- What you do in the demo is not kept.
- A cookie remembers the language if you chose one. The sign-in page of our server sets another, which keeps you signed in there for a week.

## On our server

Only if you have an AqMoney account:

| What            | Details                                                                                                                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login           | Your email, a name taken from it, your main currency, and your password as a salted hash.                                                                                                 |
| Finances        | Everything you enter or import: accounts, categories, budgets, plans, and transactions with their payees and comments. An import from ZenMoney also brings the places ZenMoney has saved. |
| Settings        | If you sync them: how you set the app up, and what you marked on Events and Subscriptions.                                                                                                |
| ZenMoney token  | Only if you turn this on. It is encrypted with a key of the server, so whoever runs the server can read it.                                                                               |
| Apps you let in | Which apps and assistants you allowed into your account, and hashes of their tokens.                                                                                                      |

Your IP address and browser are not stored with your account. The address is held in memory for up to an hour, to limit password guessing. The server keeps no log of requests and sends no emails.

Cloudflare keeps the past states of the database for 30 days, so what you erase can be restored during that time. We may also have a copy of the whole database from before the server was moved or repaired.

## Who else gets something

| Who                                    | What they get                                                                                                                                                         | When                                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Your token and your finances.                                                                                                                                         | You sign in with ZenMoney, or turn on Also write to ZenMoney or Sync with ZenMoney.                                                                                           |
| Cloudflare                             | Your IP address, your browser and the address you open, with the filters in it. It keeps a sample of this for 31 days. We can see that sample and cannot turn it off. | Always. It hosts the app and our server.                                                                                                                                      |
| Google                                 | The website of a shop, such as `magnum.kz`, to get its logo. With it comes your IP address, but no amount, account or date.                                           | A payee with a known website is on the screen. There is no switch for this yet.                                                                                               |
| [Frankfurter](https://frankfurter.dev) | Currency codes, dates and your IP address.                                                                                                                            | The app needs exchange rates.                                                                                                                                                 |
| Operators of fiscal receipts           | The number and date of a receipt and the number of its till.                                                                                                          | You look up a receipt with an AqMoney account. Our server asks them, not your device. If you open the receipt's own page, your device does, and they see your IP address too. |
| An AI assistant                        | What you ask it to read or change.                                                                                                                                    | You connected one yourself.                                                                                                                                                   |
| People you share an account with       | The accounts you share. [Who sees what](docs/internals/shared-access.md).                                                                                             | You invited them.                                                                                                                                                             |

With ZenMoney, receipts are looked up at ZenMoney. From a browser this goes through aqmoney.app, because ZenMoney does not answer browsers directly. Your token and the code of the receipt pass through. They are not stored or logged.

To sign in with ZenMoney you need its token. The link next to that field goes to zerro.app, another open-source app. It is not ours.

## Analytics we did not mean to have

Cloudflare turned on its Web Analytics for aqmoney.app by itself on 5 December 2026, when we added the domain. We noticed it and turned it off on 1 January 2027. By then it had counted about 20 page views, all of the front page and of the API documentation. It did not count a single page of the app or of the sign-in. Cloudflare's reports of failed connections (NEL) were on as well, and are off now.

## Opt out and erase

| You want                                   | What to do                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Not to give us your finances               | Sign in with ZenMoney, [run your own server](docs/operations/server.md), or look around in the demo.                                                                                                                                                                                                                          |
| To take your data with you                 | Settings, Export and backup: a CSV file, or one file with everything.                                                                                                                                                                                                                                                         |
| To remove it from a device                 | Sign out on it. The sign-in and the copy of your data are deleted.                                                                                                                                                                                                                                                            |
| To stop syncing settings                   | Settings, Sync between devices: turn off what you do not want to sync. What is already on the server stays there.                                                                                                                                                                                                             |
| To take back the ZenMoney token            | Turn off ZenMoney token in the same place. It is deleted from the server.                                                                                                                                                                                                                                                     |
| To erase a transaction                     | Delete it. It is gone from the app. In the database it stays, marked as deleted, as ZenMoney does it, until its account is deleted.                                                                                                                                                                                           |
| To erase an account and all that was on it | Delete its transactions and plans, then the account. All of them are then gone from the database.                                                                                                                                                                                                                             |
| To delete your login and everything else   | There is no button yet. [Open an issue](https://github.com/QaraLabs/aqmoney/issues/new) that says only that you want this. Issues are public, so write no email and no figures. We will give you a word to type as the name of an account or a category in the app. That is how we find your login and know that it is yours. |

## With your own server

If you run the server yourself, nothing from it comes to us, and you are the one who can read it.

## Check it yourself

- [The rules this code follows](AGENTS.md#privacy), case by case.
- [What a page of the app may load](apps/web/public/_headers).
- [Every table of the server's database](apps/server/src/persistence/schema).
- [Every change to this page](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). A change to what is kept or sent has to change it too.

Something is missing or wrong? [Open an issue](https://github.com/QaraLabs/aqmoney/issues/new).
