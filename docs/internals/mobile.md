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

Expo stays at the SDK the installed Xcode can compile: SDK 58 needs a newer Xcode.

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

## Screens

- There is no URL. The month, the filters and the open account live in atoms (`src/lib/view.ts`) and
  are reset when the account changes.
- Messages are functions, so a screen that shows them calls `useLocale()` to draw again when the
  language changes.
- Forms hold their values in plain state (`src/editor/use-entry.ts`) over core's drafts, not in TanStack
  Form.
- Colours are the tokens in `src/lib/theme.ts`, the same values as the web's. Core names colours in
  CSS; `src/lib/color.ts` turns them into hex.
- Amounts are typed on the form's own keypad (`src/editor`), into fields that take the focus without
  bringing up the system's keyboard.

## Traps

- A `modal` screen is already below the status bar: do not add `insets.top`.
- The root of a `formSheet` screen, and any view around a sideways `ScrollView` in it, needs
  `collapsable={false}`, or the sheet measures the wrong height.
- iOS shows its AutoFill menu over an empty field that was touched, and closing it swallows the next
  tap. The amount fields focus themselves instead (`amount-field.tsx`).
