# iPhone app

`apps/mobile` is `packages/core` with screens of its own, written with Expo and React Native. It
shares no component with the web app: what both must agree on belongs in core
([Core](./core.md)).

## Running it

You need Xcode 26.3 and CocoaPods. `apps/mobile/ios` is generated and never committed: change
`app.config.ts`, not the Xcode project.

```sh
vp install
cd apps/mobile
npx expo run:ios   # writes the Xcode project, builds it and opens the simulator
npx expo start --dev-client   # after that, unless a native package changed
```

Expo stays at the SDK the installed Xcode can compile: SDK 58 needs a newer Xcode. Built with Xcode 27, an
app must open its window from a scene or iOS stops it at launch; `scripts/scene-delegate.mjs` turns on
Expo's own scene delegate, which the SDK 57 template does not use yet.

## The device under core

`src/platform` is the phone's side of core's `platform.ts`. `src/app/_layout.tsx` imports it before
anything else, because core reads the locale and storage as it loads.

- **Hermes is not a browser.** It has no `Intl.PluralRules`, `DisplayNames` or `Locale`, and parts of
  `NumberFormat` and `DateTimeFormat` differ. `install.ts` and `intl.ts` fill in what core uses. A new
  `Intl` option in core needs a check on the phone, not only in Node.
- **`fetch` is wrapped** (`fetch.ts`) so it fails as a browser's does. Core tells "no network" from "the
  server said no" by the error's type.
- **Storage.** Secrets go to the Keychain, everything else to the encrypted SQLite file. iOS keeps
  Keychain items when an app is deleted, so a secret counts only when a row in the file names it: a
  reinstalled app is signed out. Each secret has two Keychain slots, and the row moves to the new one
  in the same transaction as the data, so a crash leaves the old sign-in or the new one, never half.
- **Signing in to a server** opens the server's page in a system browser sheet that keeps nothing,
  and comes back to `app.aqmoney:/connect/callback`. That address is in the client metadata the web
  app serves at `/api/oauth-client`, so a server accepts the phone only once the web app that lists it
  is deployed. Any app could claim a scheme like that, so the server always asks the reader to allow it.

## Payments from Shortcuts

On iOS 27 and later a personal automation can hand each Apple Pay payment, or a bank's notification, to
an AqMoney action, and it becomes a transaction (Settings, Automation).

- **The action only queues.** `shortcuts/PaymentsModule.swift` runs without JavaScript, often with the
  app closed. It opens the encrypted file itself and adds a row to `shortcut_payments`; it never touches
  the replica or a token. The app records the queue through the sync engine when it is next open
  (`src/automation/inbox.tsx`).
- **Shortcuts sees only what the reader turned on:** the names of the accounts in `shortcut_accounts`.
  With an account off, or nobody signed in, the action fails and stores nothing. Signing out empties
  both tables.
- **A notification's text is never stored.** `Payment.swift` takes the kind, amount, currency and payee
  out of it, and ignores anything that is not a completed payment: it can hold a balance or a code.
- **A payment's id is its transaction's id,** so recording one again changes nothing.
- **Nothing is guessed** (`judge` in `src/automation/payments.ts`). A refund, a transfer, another
  currency than the account's or an unreadable amount waits for the reader. So does a payment that looks
  like a transaction already there, and a recorded one the bank brings again within three days. Only
  Wallet's payment and the bank's notification of the same amount within ten minutes are taken for one.
- Names of the actions are the `intent_` messages. `scripts/shortcut-strings.mjs` copies them into the
  Xcode project, so run `npx expo prebuild` after changing one.

## Screens

- There is no URL. The month, the filters and the open account live in atoms (`src/lib/view.ts`) and
  are reset when the account changes.
- Messages are functions, so a screen that shows them calls `useLocale()` to draw again when the
  language changes.
- Forms hold their values in plain state (`src/editor/use-entry.ts`) over core's drafts, not in TanStack
  Form.
- Colours are the tokens in `src/lib/theme.ts`, the same values as the web's. Core names colours in
  CSS; `src/lib/color.ts` turns them into hex.
- Transfers, moves into savings and debts are plain ink on a grey disc in a list of transactions, not
  `transfer` blue as on the web, and plans ahead in Budget are grey. A limit's bar is ink, red past the limit.
- Three tabs: Home is what there is and what happened, Budget is one month, planned and looked back on, and Insights
  is the longer view over a period. Net worth has no tab: the balance on Home and the figure on Insights open it.
- Budget and Insights are built the same way: two figures of one size in two columns (`src/components/summary.tsx`), a
  drawing, the control that steers the drawing right under it, then rows on the page itself. Expenses or income is one
  switch over the list, and a total is written once on a page. Transactions stand in cards by day, and so do forms and
  settings (`src/components/group.tsx`). A category keeps its colour on a transaction's disc and in Insights; Budget's
  bars and icons are ink, so red there is only ever a limit gone over.
- What is behind a figure opens in a drawer over the page (`app/spending.tsx`: a category, a payee or what has no
  category, in a month or a stretch of days). No page sends the reader to another tab for it. The drawer's median is of
  the last twelve whole months with something in them.
- No tab has its name over it: the bar at the foot says it. Home and Budget have only buttons at the top, and Insights,
  which has none, has no bar there.
- A control stands in one place. Budget's months are chosen on the bars alone, which scroll through every month there is
  and a year ahead; tapping the tab again comes back to this one.
- Home's list is narrowed by an account in the row of circles, and by type, category and period under it
  (`src/components/filter-bar.tsx`). What a long press on a row narrows to, as a payee, joins them while it is on.
- Plans are changed all at once in `app/limits.tsx`, or one at a time on the category's drawer. The schedule has a calendar
  over its list (`src/components/plan-calendar.tsx`) and is never narrowed by Home's filters.
- Insights says in words what changed (`packages/core/src/insights`): each finding has a threshold, so a quiet period has
  few. The categories that moved are cards with their bars before and now; the rest are a line each.
- Amounts are typed on the form's own keypad (`src/editor`), into fields that take the focus without
  bringing up the system's keyboard.

## Traps

- A `modal` screen is already below the status bar: do not add `insets.top`.
- The root of a `formSheet` screen, and any view around a sideways `ScrollView` in it, needs
  `collapsable={false}`, or the sheet measures the wrong height.
- Hermes has no `toSorted`, and the type check does not say so: sort a copy.
- iOS shows its AutoFill menu over an empty field that was touched, and closing it swallows the next
  tap. The amount fields focus themselves instead (`amount-field.tsx`).
