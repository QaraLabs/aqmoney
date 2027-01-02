# Core

`packages/core` is AqMoney without a screen. A client is `@aqmoney/core` plus its own screens and
its own platform.

## What belongs there

- Anything two clients must agree on: the replica and sync, sign-in, the ledger, budget, schedule, savings, insights and
  projection totals, the drafts behind the forms and how they are written, filters, settings and their
  sync, and every message.
- React hooks that read the replica are fine. Components, CSS, icons and routes are not: a hook that
  reads the URL stays with the app that has one.

Core runs in a browser, on a phone and in Node tests, so it uses only what all three have:
`fetch`, `crypto`, `Intl`, `localStorage` (which the phone app supplies). Its types include the DOM's,
for those, so nothing but this rule stops a stray `window` or `document`.

## The platform

What differs by device comes through [`src/platform.ts`](../../packages/core/src/platform.ts): where
the sign-in and the replica are kept, whether there is a network, when the app comes back to the front.
An app calls `setPlatform` before anything renders. The web app does it in
[`apps/web/src/platform.ts`](../../apps/web/src/platform.ts), which `router.tsx` imports first.

Storage has one rule every platform keeps: a write states which sign-in it belongs to, and is refused
if another one took over. That is what stops a sync that was already running from bringing back data
the reader signed out of. What a platform is given to keep is sealed already, by the app's lock
([Encryption](./encryption.md#on-a-device)).

## Reading the whole ledger

A screen is made of many components that want the same rows and the same totals, and an account has tens of thousands of
transactions. Two rules keep that from being paid for in each:

- The entity hooks read one list per collection
  ([`rows.ts`](../../packages/core/src/shared/api/zenmoney/rows.ts)) and hand out the same array until a row changes. A
  live query in a hook would filter and sort everything again for each component, about a third of a second on a phone.
- What is worked out from every transaction is wrapped in
  [`shared`](../../packages/core/src/lib/shared.ts), outside the component: one result for the same rows, whoever asks.
  `useMemo` is per component, and starts over when React draws a new one twice. Results are held by the rows they came
  from, so signing out leaves none behind.

ISO dates are compared with `compareDates`, not `localeCompare`, which on a phone asks the system about every pair. `Intl`
formatters come from `lib/intl.ts`, which keeps the ones it made.

## Imports

`#/` means the package's own `src`, resolved by `imports` in each `package.json`, so the same specifier
points at different files in core and in an app. A `paths` entry in a `tsconfig.json` would override
that for core's files too, and is why there is none.
