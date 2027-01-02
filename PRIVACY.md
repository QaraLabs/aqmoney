# Privacy · Конфиденциальность · Құпиялылық

[English](#english) · [Русский](#русский) · [Қазақша](#қазақша)

## English

What AqMoney keeps, who can see it, and how to opt out or erase it. This is about the code in this repository and the two addresses we run: aqmoney.app, the app, and api.aqmoney.app, our server. It says what is true today.

### In short

- The app has no ads, analytics, trackers or crash reports. Nobody buys or gets your data for marketing.
- **Signed in with ZenMoney**, your finances are on your device and in ZenMoney. We do not have them.
- **With an account on our server**, your finances are in our database. They are not end-to-end encrypted, so whoever runs the server can read them.
- **You cannot delete an account on our server by yourself yet.** See [what you can do](#opt-out-and-erase).

### On your device

The app keeps your sign-in, a copy of your data so that it opens without a connection, changes that are not sent yet, and your settings.

- In a browser all of it is unencrypted. Anyone who can open your browser profile can read it.
- On an iPhone the sign-in is in the Keychain, and the rest is in an encrypted file. Payments that Shortcuts hands over are kept there too, without the text of the notification.
- What you do in the demo is not kept.
- A cookie remembers the language if you chose one. The sign-in page of our server sets another, which keeps you signed in there for a week.

### On our server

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

### Who else gets something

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

### Opt out and erase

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

### With your own server

If you run the server yourself, nothing from it comes to us, and you are the one who can read it.

### Check it yourself

- [The rules this code follows](AGENTS.md#privacy), case by case.
- [What a page of the app may load](apps/web/public/_headers).
- [Every table of the server's database](apps/server/src/persistence/schema).
- [Every change to this page](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). A change to what is kept or sent has to change it too.

Something is missing or wrong? [Open an issue](https://github.com/QaraLabs/aqmoney/issues/new).

## Русский

Что хранит AqMoney, кто это видит, как отказаться и как стереть. Речь о коде из этого репозитория и о двух наших адресах: aqmoney.app (приложение) и api.aqmoney.app (наш сервер). Здесь написано, как есть сейчас.

### Коротко

- В приложении нет рекламы, аналитики, трекеров и отчётов о сбоях. Ваши данные не продаются и никому не передаются для рекламы.
- **Если вы вошли через ZenMoney**, ваши финансы лежат на вашем устройстве и в ZenMoney. У нас их нет.
- **Если у вас аккаунт на нашем сервере**, ваши финансы лежат в нашей базе. Сквозного шифрования нет, поэтому владелец сервера может их прочитать.
- **Удалить аккаунт на нашем сервере самостоятельно пока нельзя.** Смотрите, [что можно сделать](#как-отказаться-и-как-стереть).

### На вашем устройстве

Приложение хранит данные для входа, копию ваших данных, чтобы открываться без сети, ещё не отправленные изменения и настройки.

- В браузере всё это не зашифровано. Прочитать может любой, кто откроет ваш профиль браузера.
- На iPhone данные для входа лежат в «Связке ключей», остальное в зашифрованном файле. Там же хранятся платежи, которые передали «Команды», но без текста уведомлений.
- То, что вы делаете в демо, не сохраняется.
- Если вы выбрали язык, его помнит cookie. Страница входа нашего сервера ставит ещё один: с ним вы неделю не вводите там пароль заново.

### На нашем сервере

Только если у вас есть аккаунт AqMoney:

| Что                     | Подробнее                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Вход                    | Почта, имя, взятое из неё, основная валюта и пароль в виде хеша с солью.                                                                                                                        |
| Финансы                 | Всё, что вы вводите или импортируете: счета, категории, бюджеты, планы и операции с получателями и комментариями. При импорте из ZenMoney попадают и места операций, если ZenMoney их сохранил. |
| Настройки               | Если вы их синхронизируете: как вы настроили приложение и что отметили в «Событиях» и «Подписках».                                                                                              |
| Токен ZenMoney          | Только если вы это включили. Он зашифрован ключом сервера, поэтому владелец сервера может его прочитать.                                                                                        |
| Подключённые приложения | Каким приложениям и ассистентам вы дали доступ, и хеши их токенов.                                                                                                                              |

Ваш IP-адрес и браузер вместе с аккаунтом не хранятся. Адрес до часа остаётся в памяти, чтобы ограничить подбор паролей. Сервер не ведёт журнал запросов и не отправляет писем.

Cloudflare хранит прошлые состояния базы 30 дней, поэтому в это время стёртое можно восстановить. Ещё у нас может быть копия всей базы, сделанная перед переездом или ремонтом сервера.

### Кто ещё что-то получает

| Кто                                    | Что получает                                                                                                                                                             | Когда                                                                                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Ваш токен и ваши финансы.                                                                                                                                                | Вы вошли через ZenMoney либо включили «Дублировать изменения в ZenMoney» или «Синхронизация с ZenMoney».                                                                                           |
| Cloudflare                             | Ваш IP-адрес, браузер и адрес, который вы открываете, вместе с фильтрами в нём. Выборку таких запросов она хранит 31 день. Мы эту выборку видим и отключить её не можем. | Всегда. На Cloudflare работают и приложение, и наш сервер.                                                                                                                                         |
| Google                                 | Сайт магазина, например `magnum.kz`, чтобы показать его логотип. Вместе с запросом приходит ваш IP-адрес, но не суммы, счета или даты.                                   | На экране есть получатель с известным сайтом. Выключателя для этого пока нет.                                                                                                                      |
| [Frankfurter](https://frankfurter.dev) | Коды валют, даты и ваш IP-адрес.                                                                                                                                         | Приложению нужны курсы валют.                                                                                                                                                                      |
| Операторы фискальных чеков             | Номер и дата чека и номер кассы.                                                                                                                                         | Вы ищете чек, и у вас аккаунт AqMoney. Запрос отправляет наш сервер, а не ваше устройство. Если вы открываете страницу самого чека, её запрашивает ваше устройство, и оператор видит ваш IP-адрес. |
| ИИ-ассистент                           | То, что вы просите его прочитать или изменить.                                                                                                                           | Вы сами его подключили.                                                                                                                                                                            |
| Люди, с которыми вы делите аккаунт     | Общие счета. [Кто что видит](docs/internals/shared-access.md) (на английском).                                                                                           | Вы их пригласили.                                                                                                                                                                                  |

С ZenMoney чеки ищутся в самом ZenMoney. Из браузера такой запрос идёт через aqmoney.app, потому что напрямую браузерам ZenMoney не отвечает. Ваш токен и код чека только проходят через сайт: они не сохраняются и не попадают в журнал.

Для входа через ZenMoney нужен его токен. Ссылка рядом с этим полем ведёт на zerro.app, другое приложение с открытым кодом. Оно не наше.

### Как отказаться и как стереть

| Вы хотите                            | Что сделать                                                                                                                                                                                                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Не отдавать нам свои финансы         | Войдите через ZenMoney, [запустите свой сервер](docs/operations/server.md) или посмотрите демо.                                                                                                                                                                                                                            |
| Забрать свои данные                  | «Настройки», «Экспорт и копии»: файл CSV или один файл со всем сразу.                                                                                                                                                                                                                                                      |
| Убрать данные с устройства           | Выйдите из аккаунта на нём. Данные для входа и копия ваших данных удалятся.                                                                                                                                                                                                                                                |
| Перестать синхронизировать настройки | «Настройки», «Синхронизация между устройствами»: выключите то, что не хотите синхронизировать. Уже сохранённое на сервере там останется.                                                                                                                                                                                   |
| Забрать токен ZenMoney               | Выключите «Токен ZenMoney» там же. С сервера он удалится.                                                                                                                                                                                                                                                                  |
| Стереть операцию                     | Удалите её. Из приложения она исчезнет. В базе она останется с пометкой об удалении, как это делает и ZenMoney, пока не удалён её счёт.                                                                                                                                                                                    |
| Стереть счёт и всё, что на нём было  | Удалите его операции и планы, затем сам счёт. После этого их не будет и в базе.                                                                                                                                                                                                                                            |
| Удалить вход и всё остальное         | Кнопки пока нет. [Создайте issue](https://github.com/QaraLabs/aqmoney/issues/new) и напишите в нём только то, что хотите этого. Issue видны всем, поэтому не пишите почту и суммы. Мы дадим слово, которое нужно ввести в приложении как название счёта или категории. По нему мы найдём ваш аккаунт и поймём, что он ваш. |

### Если сервер ваш

Если вы запустили сервер сами, с него к нам ничего не приходит, и прочитать данные можете вы, а не мы.

### Проверьте сами

- [Правила, которым следует этот код](AGENTS.md#privacy), по каждому случаю.
- [Что может загрузить страница приложения](apps/web/public/_headers).
- [Все таблицы базы на сервере](apps/server/src/persistence/schema).
- [Все изменения этой страницы](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). Если меняется то, что хранится или отправляется, должна измениться и она.

Чего-то не хватает или что-то неверно? [Создайте issue](https://github.com/QaraLabs/aqmoney/issues/new).

## Қазақша

AqMoney нені сақтайды, оны кім көреді, қалай бас тартуға және өшіруге болады. Бұл бет осы репозиторийдегі код пен біздің екі мекенжай туралы: aqmoney.app (қолданба) және api.aqmoney.app (біздің сервер). Мұнда қазіргі жағдай жазылған.

### Қысқаша

- Қолданбада жарнама, аналитика, трекер және ақау туралы есептер жоқ. Деректеріңіз сатылмайды және жарнама үшін ешкімге берілмейді.
- **ZenMoney арқылы кірсеңіз**, қаржыңыз құрылғыңызда және ZenMoney-де сақталады. Бізде ол жоқ.
- **Біздің серверде аккаунтыңыз болса**, қаржыңыз біздің дерекқорда сақталады. Ол өтпелі шифрланбайды, сондықтан сервер иесі оны оқи алады.
- **Біздің сервердегі аккаунтты әзірге өзіңіз жоя алмайсыз.** [Не істеуге болатынын](#қалай-бас-тартуға-және-өшіруге-болады) қараңыз.

### Құрылғыңызда

Қолданба кіру деректерін, желісіз ашылу үшін деректеріңіздің көшірмесін, әлі жіберілмеген өзгерістерді және параметрлерді сақтайды.

- Браузерде мұның бәрі шифрланбаған. Браузер профиліңізді аша алатын кез келген адам оны оқи алады.
- iPhone-да кіру деректері Keychain ішінде, қалғаны шифрланған файлда сақталады. «Пәрмендер» жіберген төлемдер де сонда, бірақ хабарландыру мәтінінсіз сақталады.
- Демода істегеніңіз сақталмайды.
- Тіл таңдасаңыз, оны cookie есте сақтайды. Біздің сервердің кіру беті тағы біреуін қояды: сонымен сол жерде бір апта бойы құпиясөзді қайта енгізбейсіз.

### Біздің серверде

AqMoney аккаунтыңыз болса ғана:

| Не                   | Толығырақ                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Кіру                 | Поштаңыз, одан алынған атыңыз, негізгі валютаңыз және құпиясөзіңіздің тұз қосылған хеші.                                                                                       |
| Қаржы                | Өзіңіз енгізген не импорттағанның бәрі: шоттар, санаттар, бюджеттер, жоспарлар, алушысы мен пікірі бар операциялар. ZenMoney-ден импорттағанда, ол сақтаған орындар да түседі. |
| Параметрлер          | Синхрондасаңыз: қолданбаны қалай баптағаныңыз, «Оқиғалар» мен «Жазылымдарда» нені белгілегеніңіз.                                                                              |
| ZenMoney токені      | Өзіңіз қоссаңыз ғана. Ол сервердің кілтімен шифрланған, сондықтан сервер иесі оны оқи алады.                                                                                   |
| Қосылған қолданбалар | Қай қолданбалар мен ассистенттерге рұқсат бергеніңіз және олардың токендерінің хештері.                                                                                        |

IP мекенжайыңыз бен браузеріңіз аккаунтпен бірге сақталмайды. Құпиясөзді іріктеп табуды шектеу үшін мекенжай жадта бір сағатқа дейін тұрады. Сервер сұраулар журналын жүргізбейді және хат жібермейді.

Cloudflare дерекқордың бұрынғы күйлерін 30 күн сақтайды, сондықтан осы уақытта өшірілгенді қалпына келтіруге болады. Серверді көшірер не жөндер алдында жасалған бүкіл дерекқордың көшірмесі де бізде болуы мүмкін.

### Тағы кім не алады

| Кім                                    | Не алады                                                                                                                                                                   | Қашан                                                                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZenMoney                               | Токеніңіз бен қаржыңыз.                                                                                                                                                    | ZenMoney арқылы кірдіңіз не «ZenMoney-ге де жазу» немесе «ZenMoney-мен синхрондау» қостыңыз.                                                                                  |
| Cloudflare                             | IP мекенжайыңыз, браузеріңіз және ашқан мекенжайыңыз, ішіндегі сүзгілерімен бірге. Осындай сұраулардың іріктемесін 31 күн сақтайды. Біз оны көреміз, бірақ өшіре алмаймыз. | Әрқашан. Қолданба да, біздің сервер де Cloudflare-де жұмыс істейді.                                                                                                           |
| Google                                 | Логотипін көрсету үшін дүкеннің сайты, мысалы `magnum.kz`. Сұраумен бірге IP мекенжайыңыз барады, бірақ сома, шот не күн бармайды.                                         | Экранда сайты белгілі алушы бар. Мұны өшіретін қосқыш әзірге жоқ.                                                                                                             |
| [Frankfurter](https://frankfurter.dev) | Валюта кодтары, күндер және IP мекенжайыңыз.                                                                                                                               | Қолданбаға валюта бағамдары керек.                                                                                                                                            |
| Фискалдық чек операторлары             | Чектің нөмірі мен күні және кассаның нөмірі.                                                                                                                               | AqMoney аккаунтымен чек іздедіңіз. Сұрауды құрылғыңыз емес, біздің сервер жібереді. Чектің өз бетін ашсаңыз, оны құрылғыңыз сұрайды, сонда оператор IP мекенжайыңызды көреді. |
| ЖИ ассистенті                          | Оқуды не өзгертуді сұрағаныңыз.                                                                                                                                            | Оны өзіңіз қостыңыз.                                                                                                                                                          |
| Аккаунтты бөлісетін адамдар            | Ортақ шоттар. [Кім нені көреді](docs/internals/shared-access.md) (ағылшынша).                                                                                              | Оларды өзіңіз шақырдыңыз.                                                                                                                                                     |

ZenMoney-мен чектер ZenMoney-дің өзінен ізделеді. Браузерден мұндай сұрау aqmoney.app арқылы өтеді, себебі ZenMoney браузерлерге тікелей жауап бермейді. Токеніңіз бен чектің коды сайт арқылы тек өтеді: олар сақталмайды және журналға жазылмайды.

ZenMoney арқылы кіру үшін оның токені керек. Сол өрістің жанындағы сілтеме zerro.app-қа апарады. Бұл коды ашық басқа қолданба, ол біздікі емес.

### Қалай бас тартуға және өшіруге болады

| Қалауыңыз                          | Не істеу керек                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Бізге қаржыңызды бермеу            | ZenMoney арқылы кіріңіз, [өз серверіңізді іске қосыңыз](docs/operations/server.md) немесе демоны көріңіз.                                                                                                                                                                                                                    |
| Деректеріңізді алып кету           | «Параметрлер», «Экспорт, көшірме»: CSV файлы не бәрі бір файлда.                                                                                                                                                                                                                                                             |
| Деректерді құрылғыдан кетіру       | Сол құрылғыда аккаунттан шығыңыз. Кіру деректері мен деректеріңіздің көшірмесі жойылады.                                                                                                                                                                                                                                     |
| Параметрлерді синхрондауды тоқтату | «Параметрлер», «Құрылғылар арасында синхрондау»: синхрондағыңыз келмейтінін өшіріңіз. Серверде бұрын сақталғаны сонда қалады.                                                                                                                                                                                                |
| ZenMoney токенін қайтарып алу      | Сол жерде «ZenMoney токенін» өшіріңіз. Ол серверден жойылады.                                                                                                                                                                                                                                                                |
| Операцияны өшіру                   | Оны жойыңыз. Қолданбадан ол кетеді. Дерекқорда ол шоты жойылғанша «жойылған» деген белгімен қалады, ZenMoney де солай істейді.                                                                                                                                                                                               |
| Шотты және ондағының бәрін өшіру   | Операциялары мен жоспарларын, содан кейін шоттың өзін жойыңыз. Сонда олар дерекқорда да қалмайды.                                                                                                                                                                                                                            |
| Кіруді және қалғанның бәрін жою    | Әзірге түймесі жоқ. [Issue ашып](https://github.com/QaraLabs/aqmoney/issues/new), тек осыны қалайтыныңызды жазыңыз. Issue бәріне көрінеді, сондықтан пошта мен сомаларды жазбаңыз. Біз бір сөз береміз, оны қолданбада шоттың не санаттың атауы етіп енгізесіз. Сол арқылы аккаунтыңызды тауып, оның сіздікі екенін білеміз. |

### Сервер өзіңіздікі болса

Серверді өзіңіз іске қоссаңыз, одан бізге ештеңе келмейді, деректерді біз емес, өзіңіз оқи аласыз.

### Өзіңіз тексеріңіз

- [Осы код ұстанатын ережелер](AGENTS.md#privacy), әр жағдай бойынша.
- [Қолданба беті нені жүктей алады](apps/web/public/_headers).
- [Сервердегі дерекқордың барлық кестесі](apps/server/src/persistence/schema).
- [Осы беттің барлық өзгерісі](https://github.com/QaraLabs/aqmoney/commits/main/PRIVACY.md). Сақталатын не жіберілетін нәрсе өзгерсе, бұл бет те өзгеруі керек.

Бірдеңе жетіспей ме не қате ме? [Issue ашыңыз](https://github.com/QaraLabs/aqmoney/issues/new).
