# Privacy · Конфиденциальность · Құпиялылық

[English](#english) · [Русский](#русский) · [Қазақша](#қазақша)

## English

What AqMoney keeps, who can see it, and how to opt out or erase it. This is about the code in this repository and the two addresses we run: aqmoney.app, the app, and api.aqmoney.app, our server. It says what is true today.

### In short

- The app has no ads, analytics, trackers or crash reports. Nobody buys or gets your data for marketing.
- **Signed in with ZenMoney**, your finances are on your device and in ZenMoney. We do not have them.
- **With an account on our server**, your finances, synced settings and saved ZenMoney token are end-to-end encrypted on your device with your account key. Whoever runs the server cannot read them, unless you give the key to an AI assistant.
- **You can delete your account on our server yourself** in Settings, Account.
- **On your device** the app is locked, and your data there is encrypted. Your face, your finger or a password opens it.

### On your device

The app keeps your sign-in (a ZenMoney token, or an AqMoney server's address and account key), a copy of your data so that it opens without a connection, changes that are not sent yet, and your settings.

- All of it but the settings is encrypted. Face ID, Touch ID, Windows Hello or your device’s PIN opens it, or a password you choose for the app on this device. None of these comes to us, so we cannot open the app for you: if you cannot either, you erase its data there and sign in again.
- The app asks who you are each time it opens, and after five minutes without use. You can choose another time, but not turn it off.
- The settings are how the app looks, which accounts you picked for it, and the address of your own server, if you have one. They are not encrypted, and hold no names and no amounts.
- The browser's history keeps the addresses of the pages you opened, with the filters and the search in them.
- On an iPhone everything is in an encrypted file besides. Shortcuts can hand over a payment while the app is locked, so payments on the way, your links between cards and accounts, and the names of your accounts open there without your face or password. The text of a notification is not kept.
- In a browser a passkey does this: the one that signs you in to your AqMoney account, or one made for this device alone. Your browser or OS password manager keeps it, may sync it across your own devices, and may use it in its maker’s cloud. We never see it. After you sign out it may stay in your list of passkeys.
- The picture of your account key that the app offers to save is yours to look after: whoever gets it, from a cloud that keeps your photos too, can open your account. The code on it is a link to aqmoney.app with the key in it, and a browser does not send that part to us.
- While the app is open, an extension that you let into its page, or a virus, can read what you see.
- What you do in the demo is not kept.
- A cookie remembers the language if you chose one.

### On our server

Only if you have an AqMoney account (or sync settings through our server):

| What                      | Details                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login                     | A login identifier and the SHA-256 hash of a login secret, both derived from your account key, and a sealed copy of the account's vault key. No email, no name and no password. The app never sends your account key in a form that the server could open.                                                                                                                                      |
| Finances                  | Sealed entries of everything you enter or import: accounts, categories, budgets, plans, and transactions with their payees, comments and places. Each entry is compressed, padded to an order of magnitude and sealed with AES-256-GCM before leaving your device ([details](docs/internals/encryption.md)). The server sees only entry numbers, padded sizes and timestamps, not the contents. |
| Settings & ZenMoney token | If you sync settings or save your ZenMoney token across devices, they are stored as sealed records encrypted with a key derived from your account key. The server cannot read them.                                                                                                                                                                                                             |
| Passkeys                  | If you add one: your account key, sealed by a secret that only the passkey makes, an identifier and the SHA-256 hash of an access secret made by it too, and a sealed note of the device and the day. The server can open none of it. The passkey itself is in your password manager (of Apple, Google or another company), by its rules: whoever gets into that can open your account.         |
| Invitations               | While an invitation to a shared account is waiting, its login identifier, secret hash and sealed copy of the vault key.                                                                                                                                                                                                                                                                         |

An account made with an email and a password is one that our server can still read, the email included, until you move it in the app. Moving copies it into an encrypted account and then deletes the old one with its login. The logins, settings and saved ZenMoney tokens of the people you share it with are deleted with it. If the old one could not be deleted, the app says so.

Your IP address and browser are not stored with your account. The address is held in memory for up to an hour, to limit how often accounts are made and passwords are tried. The server keeps no log of requests and sends no emails.

Cloudflare keeps the past states of the database for 30 days. For encrypted accounts those copies hold only sealed data that cannot be read without your account key. We may also have a copy of the database from before the server was moved or repaired.

### Who else gets something

| Who                                    | What they get                                                                                                                                                                                                                  | When                                                                                                                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Your token and your finances.                                                                                                                                                                                                  | You sign in with ZenMoney, import from ZenMoney, or turn on Also write to ZenMoney or Sync with ZenMoney. These calls go from your device straight to ZenMoney, not through our server.                                                                        |
| Cloudflare                             | Your IP address, your browser and the address you open, with the filters in it. It keeps a sample of this for 31 days. We can see that sample and cannot turn it off.                                                          | Always. It hosts the app and our server.                                                                                                                                                                                                                       |
| Google                                 | The website of a shop, such as `magnum.kz`, to get its logo. With it comes your IP address, but no amount, account or date.                                                                                                    | A payee with a known website is on the screen. It cannot be turned off.                                                                                                                                                                                        |
| [Frankfurter](https://frankfurter.dev) | Currency codes, dates and your IP address.                                                                                                                                                                                     | The app needs exchange rates.                                                                                                                                                                                                                                  |
| Operators of fiscal receipts           | The number and date of a receipt and the number of its till.                                                                                                                                                                   | You look up a receipt with an AqMoney account. Our server asks them, not your device. If you open the receipt's own page, your device does, and they see your IP address too.                                                                                  |
| An AI assistant                        | What you ask it to read or change.                                                                                                                                                                                             | You connected it with your account key ([guide](docs/operations/assistants.md)). It asks our server, which has the key and your finances in its memory while it answers, and neither stores nor logs them. This is the only way our server ever gets your key. |
| People you share an account with       | Everyone who shares the account holds its vault key. The app hides each person's personal accounts, but someone sharing the account who inspects the raw data can read all of it ([details](docs/internals/shared-access.md)). | You invited them.                                                                                                                                                                                                                                              |

With ZenMoney, receipts are looked up at ZenMoney. From a browser this goes through aqmoney.app, because ZenMoney does not answer browsers directly. Your token and the code of the receipt pass through. They are not stored or logged.

To sign in with ZenMoney you need its token. The link next to that field goes to zerro.app, another open-source app. It is not ours.

### Opt out and erase

| You want                                            | What to do                                                                                                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Not to give us your finances                        | Sign in with ZenMoney, [run your own server](docs/operations/server.md), or look around in the demo.                                                                                                                                                                                  |
| To take your data with you                          | Settings, Export and backup: a CSV file, or one file with everything.                                                                                                                                                                                                                 |
| To remove it from a device                          | Sign out on it. The sign-in, account key and local copy are deleted from that device.                                                                                                                                                                                                 |
| To replace your account key                         | Settings, Account, Account key, Replace the key. The old key, every passkey and every AI assistant stop working at once.                                                                                                                                                              |
| To take a passkey’s access away                     | Settings, Account, Passkeys: the bin beside it. Devices that are signed in stay so. If your password manager still offers it, delete it there too.                                                                                                                                    |
| To stop syncing settings                            | Settings, Sync between devices: turn off groups, disconnect, or erase the sync data from the server.                                                                                                                                                                                  |
| To take back the ZenMoney token                     | Turn off ZenMoney token in the same place. Its sealed record is deleted from the server.                                                                                                                                                                                              |
| To erase a transaction                              | Delete it. The app no longer counts it but keeps it, encrypted, so that you can restore it. It goes for good with the whole account.                                                                                                                                                  |
| To delete your account and everything on our server | Settings, Account, Delete account. Every sealed entry, login, passkey, invitation and synced setting of that account is deleted from our server and from this device. If you are a member of a shared account, leaving deletes your login on the server and your copy on this device. |

### With your own server

If you run the server yourself, nothing from it comes to us. Your account is still end-to-end encrypted with your account key.

### Check it yourself

- [The rules this code follows](AGENTS.md#privacy), case by case.
- [How encryption works](docs/internals/encryption.md).
- [What a page of the app may load](apps/web/public/_headers).
- [Every table of the server's database](apps/server/src/persistence/schema).
- [Every change to this page](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). A change to what is kept or sent has to change it too.

Something is missing or wrong? [Open an issue](https://github.com/QaraLabs/aqmoney/issues/new).

## Русский

Что хранит AqMoney, кто это видит, как отказаться и как стереть. Речь о коде из этого репозитория и о двух наших адресах: aqmoney.app (приложение) и api.aqmoney.app (наш сервер). Здесь написано, как есть сейчас.

### Коротко

- В приложении нет рекламы, аналитики, трекеров и отчётов о сбоях. Ваши данные не продаются и никому не передаются для рекламы.
- **Если вы вошли через ZenMoney**, ваши финансы лежат на вашем устройстве и в ZenMoney. У нас их нет.
- **Если у вас аккаунт на нашем сервере**, ваши финансы, синхронизируемые настройки и сохранённый токен ZenMoney защищены сквозным шифрованием на вашем устройстве с помощью ключа аккаунта. Владелец сервера не может их прочитать, если вы не дали ключ ИИ-ассистенту.
- **Удалить аккаунт на нашем сервере вы можете сами** в «Настройках», разделе «Аккаунт».
- **На вашем устройстве** приложение заблокировано, а ваши данные зашифрованы. Их открывает ваше лицо, отпечаток или пароль.

### На вашем устройстве

Приложение хранит данные для входа (токен ZenMoney или адрес сервера AqMoney и ключ аккаунта), копию ваших данных, чтобы открываться без сети, ещё не отправленные изменения и настройки.

- Всё, кроме настроек, зашифровано. Открывает это Face ID, Touch ID, Windows Hello или PIN-код устройства либо пароль, который вы придумали для приложения на этом устройстве. К нам ничего из этого не попадает, поэтому открыть приложение за вас мы не можем: если не получается и у вас, сотрите его данные на устройстве и войдите заново.
- Приложение спрашивает, вы ли это, при каждом открытии и после пяти минут без использования. Время можно поменять, но выключить блокировку нельзя.
- Настройки говорят, как выглядит приложение, какие счета вы для него выбрали и какой у вас адрес своего сервера, если он есть. Они не зашифрованы, названий и сумм в них нет.
- История браузера помнит адреса открытых страниц вместе с фильтрами и поиском в них.
- На iPhone всё это ещё и лежит в зашифрованном файле. «Команды» могут передать платёж, пока приложение заблокировано, поэтому платежи в пути, привязки карт к счетам и названия ваших счетов открываются там без лица и пароля. Текст уведомлений не сохраняется.
- В браузере это делает passkey: тот, которым вы входите в аккаунт AqMoney, или отдельный, только для этого устройства. Его хранит браузер или системный менеджер паролей. Он может синхронизировать его между вашими устройствами и использовать в облаке своего производителя. Мы его не видим. После выхода он может остаться в вашем списке ключей.
- Картинку с ключом аккаунта, которую приложение предлагает сохранить, храните сами: кто её получит, в том числе из облака с вашими фото, сможет открыть ваш аккаунт. На ней код со ссылкой на aqmoney.app. Ключ стоит в конце этой ссылки, и эту часть браузер нам не отправляет.
- Пока приложение открыто, расширение, которое вы пустили на его страницу, или вирус могут прочитать то, что видите вы.
- То, что вы делаете в демо, не сохраняется.
- Если вы выбрали язык, его помнит cookie.

### На нашем сервере

Только если у вас есть аккаунт AqMoney (или вы синхронизируете настройки через наш сервер):

| Что                        | Подробнее                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Вход                       | Идентификатор входа и SHA-256-хеш секрета входа, вычисленные из вашего ключа аккаунта, а также зашифрованная копия ключа хранилища. Ни почты, ни имени, ни пароля. Приложение никогда не отправляет ключ аккаунта в виде, который сервер мог бы открыть.                                                                                                                                                     |
| Финансы                    | Зашифрованные записи всего, что вы вводите или импортируете: счетов, категорий, бюджетов, планов и операций с получателями, комментариями и местами. Каждая запись сжимается, дополняется до порядка величины и шифруется AES-256-GCM до отправки с устройства ([подробнее](docs/internals/encryption.md), на английском). Сервер видит только номера записей, округлённый размер и время, но не содержимое. |
| Настройки и токен ZenMoney | Если вы синхронизируете настройки или сохраняете токен ZenMoney между устройствами, они хранятся как зашифрованные записи, запечатанные ключом, выведенным из ключа аккаунта. Сервер не может их прочитать.                                                                                                                                                                                                  |
| Passkey                    | Если вы его добавили: ваш ключ аккаунта, запечатанный секретом, который создаёт только passkey, идентификатор и SHA-256-хеш секрета доступа, тоже созданные им, и зашифрованная пометка об устройстве и дне. Открыть это сервер не может. Сам passkey лежит в вашем менеджере паролей (Apple, Google или другом) по его правилам: кто попадёт в него, сможет открыть ваш аккаунт.                            |
| Приглашения                | Пока приглашение в общий аккаунт не принято: его идентификатор, хеш секрета и зашифрованная копия ключа хранилища.                                                                                                                                                                                                                                                                                           |

Аккаунт, созданный с почтой и паролем, наш сервер ещё может прочитать, вместе с почтой, пока вы не перенесёте его в приложении. При переносе он копируется в зашифрованный аккаунт, а старый удаляется вместе со входом. С ним удаляются входы, настройки и сохранённые токены ZenMoney тех, с кем вы его делите. Если удалить старый не получилось, приложение об этом скажет.

Ваш IP-адрес и браузер вместе с аккаунтом не хранятся. Адрес до часа остаётся в памяти, чтобы ограничить создание аккаунтов и подбор паролей. Сервер не ведёт журнал запросов и не отправляет писем.

Cloudflare хранит прошлые состояния базы 30 дней. Для зашифрованных аккаунтов в этих копиях лежат только запечатанные данные, которые нельзя прочитать без ключа аккаунта. Ещё у нас может быть копия базы, сделанная перед переездом или ремонтом сервера.

### Кто ещё что-то получает

| Кто                                    | Что получает                                                                                                                                                                                                                       | Когда                                                                                                                                                                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Ваш токен и ваши финансы.                                                                                                                                                                                                          | Вы вошли через ZenMoney, импортируете из ZenMoney либо включили «Дублировать изменения в ZenMoney» или «Синхронизация с ZenMoney». Эти запросы идут с вашего устройства напрямую в ZenMoney, минуя наш сервер.                                                                    |
| Cloudflare                             | Ваш IP-адрес, браузер и адрес, который вы открываете, вместе с фильтрами в нём. Выборку таких запросов она хранит 31 день. Мы эту выборку видим и отключить её не можем.                                                           | Всегда. На Cloudflare работают и приложение, и наш сервер.                                                                                                                                                                                                                        |
| Google                                 | Сайт магазина, например `magnum.kz`, чтобы показать его логотип. Вместе с запросом приходит ваш IP-адрес, но не суммы, счета или даты.                                                                                             | На экране есть получатель с известным сайтом. Выключить это нельзя.                                                                                                                                                                                                               |
| [Frankfurter](https://frankfurter.dev) | Коды валют, даты и ваш IP-адрес.                                                                                                                                                                                                   | Приложению нужны курсы валют.                                                                                                                                                                                                                                                     |
| Операторы фискальных чеков             | Номер и дата чека и номер кассы.                                                                                                                                                                                                   | Вы ищете чек, и у вас аккаунт AqMoney. Запрос отправляет наш сервер, а не ваше устройство. Если вы открываете страницу самого чека, её запрашивает ваше устройство, и оператор видит ваш IP-адрес.                                                                                |
| ИИ-ассистент                           | То, что вы просите его прочитать или изменить.                                                                                                                                                                                     | Вы подключили его своим ключом аккаунта ([как](docs/operations/assistants.md), на английском). Он обращается к нашему серверу: пока тот отвечает, ключ и ваши финансы находятся в его памяти. Он их не хранит и не записывает в журнал. Иначе ваш ключ на наш сервер не попадает. |
| Люди, с которыми вы делите аккаунт     | У каждого участника есть ключ хранилища. Приложение скрывает личные счета друг от друга, но участник, который посмотрит сырые данные, сможет прочитать весь аккаунт ([подробнее](docs/internals/shared-access.md), на английском). | Вы их пригласили.                                                                                                                                                                                                                                                                 |

С ZenMoney чеки ищутся в самом ZenMoney. Из браузера такой запрос идёт через aqmoney.app, потому что напрямую браузерам ZenMoney не отвечает. Ваш токен и код чека только проходят через сайт: они не сохраняются и не попадают в журнал.

Для входа через ZenMoney нужен его токен. Ссылка рядом с этим полем ведёт на zerro.app, другое приложение с открытым кодом. Оно не наше.

### Как отказаться и как стереть

| Вы хотите                              | Что сделать                                                                                                                                                                                                                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Не отдавать нам свои финансы           | Войдите через ZenMoney, [запустите свой сервер](docs/operations/server.md) или посмотрите демо.                                                                                                                                                                                               |
| Забрать свои данные                    | «Настройки», «Экспорт и копии»: файл CSV или один файл со всем сразу.                                                                                                                                                                                                                         |
| Убрать данные с устройства             | Выйдите из аккаунта на нём. Данные для входа, ключ аккаунта и локальная копия удалятся с этого устройства.                                                                                                                                                                                    |
| Заменить ключ аккаунта                 | «Настройки», «Аккаунт», «Ключ аккаунта», «Заменить ключ». Старый ключ, все passkey и ИИ-ассистенты сразу перестанут работать.                                                                                                                                                                 |
| Отозвать passkey                       | «Настройки», «Аккаунт», «Passkey»: корзина рядом с ним. Устройства, где вход уже выполнен, останутся в аккаунте. Если менеджер паролей всё ещё его предлагает, удалите его и там.                                                                                                             |
| Перестать синхронизировать настройки   | «Настройки», «Синхронизация между устройствами»: выключите группы, отключите сервер или сотрите данные синхронизации с сервера.                                                                                                                                                               |
| Забрать токен ZenMoney                 | Выключите «Токен ZenMoney» там же. Его зашифрованная запись удалится с сервера.                                                                                                                                                                                                               |
| Стереть операцию                       | Удалите её. Приложение перестанет её учитывать, но сохранит в зашифрованном виде, чтобы вы могли её вернуть. Насовсем она исчезнет вместе с аккаунтом.                                                                                                                                        |
| Удалить аккаунт и всё с нашего сервера | «Настройки», «Аккаунт», «Удалить аккаунт». Все зашифрованные записи, входы, passkey, приглашения и синхронизированные настройки этого аккаунта удаляются с сервера и с этого устройства. Если вы участник общего аккаунта, выход удаляет ваш вход на сервере и вашу копию на этом устройстве. |

### Если сервер ваш

Если вы запустили сервер сами, с него к нам ничего не приходит. Ваш аккаунт всё равно защищён сквозным шифрованием вашим ключом аккаунта.

### Проверьте сами

- [Правила, которым следует этот код](AGENTS.md#privacy), по каждому случаю.
- [Как устроено шифрование](docs/internals/encryption.md) (на английском).
- [Что может загрузить страница приложения](apps/web/public/_headers).
- [Все таблицы базы на сервере](apps/server/src/persistence/schema).
- [Все изменения этой страницы](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). Если меняется то, что хранится или отправляется, должна измениться и она.

Чего-то не хватает или что-то неверно? [Создайте issue](https://github.com/QaraLabs/aqmoney/issues/new).

## Қазақша

AqMoney нені сақтайды, оны кім көреді, қалай бас тартуға және өшіруге болады. Бұл бет осы репозиторийдегі код пен біздің екі мекенжай туралы: aqmoney.app (қолданба) және api.aqmoney.app (біздің сервер). Мұнда қазіргі жағдай жазылған.

### Қысқаша

- Қолданбада жарнама, аналитика, трекер және ақау туралы есептер жоқ. Деректеріңіз сатылмайды және жарнама үшін ешкімге берілмейді.
- **ZenMoney арқылы кірсеңіз**, қаржыңыз құрылғыңызда және ZenMoney-де сақталады. Бізде ол жоқ.
- **Біздің серверде аккаунтыңыз болса**, қаржыңыз, синхрондалатын параметрлер және сақталған ZenMoney токені құрылғыңызда аккаунт кілтімен өтпелі шифрланады. Кілтті ЖИ ассистентіне бермесеңіз, сервер иесі оларды оқи алмайды.
- **Біздің сервердегі аккаунтты өзіңіз жоя аласыз** — «Параметрлер», «Аккаунт» бөлімінде.
- **Құрылғыңызда** қолданба құлыпталған, ал деректеріңіз шифрланған. Оларды бетіңіз, саусақ ізіңіз немесе құпиясөз ашады.

### Құрылғыңызда

Қолданба кіру деректерін (ZenMoney токені не AqMoney серверінің мекенжайы мен аккаунт кілті), желісіз ашылу үшін деректеріңіздің көшірмесін, әлі жіберілмеген өзгерістерді және параметрлерді сақтайды.

- Параметрлерден басқасының бәрі шифрланған. Оны Face ID, Touch ID, Windows Hello не құрылғының PIN коды немесе қолданбаға осы құрылғыда өзіңіз ойлап тапқан құпиясөз ашады. Бұлардың ешқайсысы бізге келмейді, сондықтан қолданбаны сіз үшін аша алмаймыз: өзіңіз де аша алмасаңыз, құрылғыдағы деректерін өшіріп, қайта кіріңіз.
- Қолданба әр ашылғанда және бес минут пайдаланылмаса, бұл сіз екеніңізді сұрайды. Уақытты өзгертуге болады, бірақ құлыпты өшіруге болмайды.
- Параметрлер қолданбаның қалай көрінетінін, оған қай шоттарды таңдағаныңызды және өз серверіңіз болса, оның мекенжайын айтады. Олар шифрланбаған, ішінде атаулар мен сомалар жоқ.
- Браузер тарихы ашқан беттеріңіздің мекенжайларын ішіндегі сүзгілермен және іздеумен бірге сақтайды.
- iPhone-да мұның бәрі оған қоса шифрланған файлда жатады. «Пәрмендер» төлемді қолданба құлыпталып тұрғанда да бере алады, сондықтан жолдағы төлемдер, карталардың шоттарға байланысы және шоттарыңыздың атаулары ол жерде бетсіз де, құпиясөзсіз де ашылады. Хабарландыру мәтіні сақталмайды.
- Браузерде мұны passkey істейді: AqMoney аккаунтыңызға кіргізетіні немесе тек осы құрылғыға арналған бөлегі. Оны браузер немесе жүйелік құпиясөз менеджері сақтайды. Ол passkey-ді өз құрылғыларыңыздың арасында синхрондауы және өндірушісінің бұлтында пайдалануы мүмкін. Біз оны көрмейміз. Аккаунттан шыққаннан кейін ол кілттер тізіміңізде қалуы мүмкін.
- Қолданба сақтауды ұсынатын аккаунт кілтінің суретін өзіңіз сақтаңыз: оны алған адам, соның ішінде фотоларыңыз тұрған бұлттан алса да, аккаунтыңызды аша алады. Суреттегі код aqmoney.app сайтына апаратын, ішінде кілт бар сілтеме, ал браузер оның бұл бөлігін бізге жібермейді.
- Қолданба ашық тұрғанда оның бетіне өзіңіз жіберген кеңейтім немесе вирус сіз көріп отырғанды оқи алады.
- Демода істегеніңіз сақталмайды.
- Тіл таңдасаңыз, оны cookie есте сақтайды.

### Біздің серверде

AqMoney аккаунтыңыз болса (немесе параметрлерді біздің сервер арқылы синхрондасаңыз) ғана:

| Не                              | Толығырақ                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Кіру                            | Аккаунт кілтіңізден шығарылған кіру идентификаторы мен кіру құпиясының SHA-256 хеші және қойма кілтінің шифрланған көшірмесі. Пошта да, ат та, құпиясөз де жоқ. Қолданба аккаунт кілтін сервер аша алатын түрде ешқашан жібермейді.                                                                                                                                                                   |
| Қаржы                           | Өзіңіз енгізген не импорттағанның бәрінің шифрланған жазбалары: шоттар, санаттар, бюджеттер, жоспарлар, алушысы, пікірі мен орны бар операциялар. Әр жазба құрылғыдан шықпай тұрып сығылады, өлшемі дөңгелектенеді және AES-256-GCM арқылы шифрланады ([толығырақ](docs/internals/encryption.md), ағылшынша). Сервер мазмұнын емес, тек жазба нөмірлерін, дөңгелектелген өлшемін және уақытын көреді. |
| Параметрлер мен ZenMoney токені | Параметрлерді синхрондасаңыз не ZenMoney токенін құрылғылар арасында сақтасаңыз, олар аккаунт кілтінен алынған кілтпен шифрланған жазба түрінде сақталады. Сервер оларды оқи алмайды.                                                                                                                                                                                                                 |
| Passkey                         | Қосқан болсаңыз: тек passkey жасайтын құпиямен шифрланған аккаунт кілтіңіз, оның өзі жасаған идентификатор мен қол жеткізу құпиясының SHA-256 хеші және құрылғы мен күн туралы шифрланған белгі. Сервер мұның ешқайсысын аша алмайды. Passkey-дің өзі құпиясөз менеджеріңізде (Apple, Google не басқа) оның ережесімен сақталады: оған кірген адам аккаунтыңызды аша алады.                           |
| Шақырулар                       | Ортақ аккаунтқа шақыру қабылданғанша: оның идентификаторы, құпия хеші және қойма кілтінің шифрланған көшірмесі.                                                                                                                                                                                                                                                                                       |

Пошта мен құпиясөз арқылы жасалған аккаунтты, поштасымен бірге, қолданбада көшіргеніңізше біздің сервер әлі оқи алады. Көшіргенде ол шифрланған аккаунтқа көшіріледі де, ескісі кіруімен бірге жойылады. Онымен бірге аккаунтты бөлісетін адамдардың кірулері, параметрлері мен сақталған ZenMoney токендері де жойылады. Ескісін жою мүмкін болмаса, қолданба бұл туралы айтады.

IP мекенжайыңыз бен браузеріңіз аккаунтпен бірге сақталмайды. Аккаунт ашуды және құпиясөзді іріктеп табуды шектеу үшін мекенжай жадта бір сағатқа дейін тұрады. Сервер сұраулар журналын жүргізбейді және хат жібермейді.

Cloudflare дерекқордың бұрынғы күйлерін 30 күн сақтайды. Шифрланған аккаунттар үшін бұл көшірмелерде аккаунт кілтінсіз оқылмайтын деректер ғана жатады. Серверді көшірер не жөндер алдында жасалған дерекқор көшірмесі де бізде болуы мүмкін.

### Тағы кім не алады

| Кім                                    | Не алады                                                                                                                                                                                                                                  | Қашан                                                                                                                                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Токеніңіз бен қаржыңыз.                                                                                                                                                                                                                   | ZenMoney арқылы кірдіңіз, ZenMoney-ден импорттайсыз не «ZenMoney-ге де жазу» немесе «ZenMoney-мен синхрондау» қостыңыз. Бұл сұраулар біздің сервер арқылы емес, құрылғыңыздан тікелей ZenMoney-ге барады.                                                                              |
| Cloudflare                             | IP мекенжайыңыз, браузеріңіз және ашқан мекенжайыңыз, ішіндегі сүзгілерімен бірге. Осындай сұраулардың іріктемесін 31 күн сақтайды. Біз оны көреміз, бірақ өшіре алмаймыз.                                                                | Әрқашан. Қолданба да, біздің сервер де Cloudflare-де жұмыс істейді.                                                                                                                                                                                                                    |
| Google                                 | Логотипін көрсету үшін дүкеннің сайты, мысалы `magnum.kz`. Сұраумен бірге IP мекенжайыңыз барады, бірақ сома, шот не күн бармайды.                                                                                                        | Экранда сайты белгілі алушы бар. Мұны өшіруге болмайды.                                                                                                                                                                                                                                |
| [Frankfurter](https://frankfurter.dev) | Валюта кодтары, күндер және IP мекенжайыңыз.                                                                                                                                                                                              | Қолданбаға валюта бағамдары керек.                                                                                                                                                                                                                                                     |
| Фискалдық чек операторлары             | Чектің нөмірі мен күні және кассаның нөмірі.                                                                                                                                                                                              | AqMoney аккаунтымен чек іздедіңіз. Сұрауды құрылғыңыз емес, біздің сервер жібереді. Чектің өз бетін ашсаңыз, оны құрылғыңыз сұрайды, сонда оператор IP мекенжайыңызды көреді.                                                                                                          |
| ЖИ ассистенті                          | Оқуды не өзгертуді сұрағаныңыз.                                                                                                                                                                                                           | Сіз оны аккаунт кілтіңізбен қостыңыз ([қалай](docs/operations/assistants.md), ағылшынша). Ол біздің серверге жүгінеді: сервер жауап беріп жатқанда кілт пен қаржыңыз оның жадында болады. Ол бұларды сақтамайды да, журналға жазбайды. Кілтіңіз біздің серверге басқа жолмен келмейді. |
| Аккаунтты бөлісетін адамдар            | Ортақ аккаунттың барлық қатысушысында оның қойма кілті болады. Қолданба жеке шоттарды басқалардан жасырады, бірақ шикі деректерді тексерген қатысушы бүкіл аккаунтты оқи алады ([толығырақ](docs/internals/shared-access.md), ағылшынша). | Оларды өзіңіз шақырдыңыз.                                                                                                                                                                                                                                                              |

ZenMoney-мен чектер ZenMoney-дің өзінен ізделеді. Браузерден мұндай сұрау aqmoney.app арқылы өтеді, себебі ZenMoney браузерлерге тікелей жауап бермейді. Токеніңіз бен чектің коды сайт арқылы тек өтеді: олар сақталмайды және журналға жазылмайды.

ZenMoney арқылы кіру үшін оның токені керек. Сол өрістің жанындағы сілтеме zerro.app-қа апарады. Бұл коды ашық басқа қолданба, ол біздікі емес.

### Қалай бас тартуға және өшіруге болады

| Қалауыңыз                                    | Не істеу керек                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Бізге қаржыңызды бермеу                      | ZenMoney арқылы кіріңіз, [өз серверіңізді іске қосыңыз](docs/operations/server.md) немесе демоны көріңіз.                                                                                                                                                                                                        |
| Деректеріңізді алып кету                     | «Параметрлер», «Экспорт, көшірме»: CSV файлы не бәрі бір файлда.                                                                                                                                                                                                                                                 |
| Деректерді құрылғыдан кетіру                 | Сол құрылғыда аккаунттан шығыңыз. Кіру деректері, аккаунт кілті және жергілікті көшірме осы құрылғыдан жойылады.                                                                                                                                                                                                 |
| Аккаунт кілтін ауыстыру                      | «Параметрлер», «Аккаунт», «Аккаунт кілті», «Кілтті ауыстыру». Ескі кілт те, барлық passkey мен ЖИ ассистенттері де бірден жұмысын тоқтатады.                                                                                                                                                                     |
| Passkey-ді тоқтату                           | «Параметрлер», «Аккаунт», «Passkey»: жанындағы себет. Аккаунтқа кірген құрылғылар кірген күйінде қалады. Құпиясөз менеджері оны әлі ұсынса, сол жерден де жойыңыз.                                                                                                                                               |
| Параметрлерді синхрондауды тоқтату           | «Параметрлер», «Құрылғылар арасында синхрондау»: топтарды өшіріңіз, серверді ажыратыңыз не синхрондау деректерін серверден өшіріңіз.                                                                                                                                                                             |
| ZenMoney токенін қайтарып алу                | Сол жерде «ZenMoney токенін» өшіріңіз. Оның шифрланған жазбасы серверден жойылады.                                                                                                                                                                                                                               |
| Операцияны өшіру                             | Оны жойыңыз. Қолданба оны енді есептемейді, бірақ қайтара алуыңыз үшін шифрланған күйде сақтайды. Біржола ол аккаунтпен бірге ғана жойылады.                                                                                                                                                                     |
| Аккаунтты және сервердегі барлық деректі жою | «Параметрлер», «Аккаунт», «Аккаунтты жою». Осы аккаунттың барлық шифрланған жазбалары, кірулері, passkey-лері, шақырулары мен синхрондалған параметрлері біздің серверден де, осы құрылғыдан да жойылады. Ортақ аккаунт қатысушысы болсаңыз, шығу сервердегі кіруіңізді және осы құрылғыдағы көшірмеңізді жояды. |

### Сервер өзіңіздікі болса

Серверді өзіңіз іске қоссаңыз, одан бізге ештеңе келмейді. Аккаунтыңыз бәрібір аккаунт кілтіңізбен өтпелі шифрланады.

### Өзіңіз тексеріңіз

- [Осы код ұстанатын ережелер](AGENTS.md#privacy), әр жағдай бойынша.
- [Шифрлау қалай жұмыс істейді](docs/internals/encryption.md) (ағылшынша).
- [Қолданба беті нені жүктей алады](apps/web/public/_headers).
- [Сервердегі дерекқордың барлық кестесі](apps/server/src/persistence/schema).
- [Осы беттің барлық өзгерісі](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). Сақталатын не жіберілетін нәрсе өзгерсе, бұл бет те өзгеруі керек.

Бірдеңе жетіспей ме не қате ме? [Issue ашыңыз](https://github.com/QaraLabs/aqmoney/issues/new).
