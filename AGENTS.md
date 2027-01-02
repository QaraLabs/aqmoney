<!-- intent-skills:start -->

# TanStack Intent - before editing files, run the matching guidance command.

tanstackIntent:

- id: "@tanstack/charts#build-chart-interactions"
  run: "pnpm exec intent load @tanstack/charts#build-chart-interactions"
  for: "Compose TanStack Charts focus, tooltips, controlled selections, cursors, brushes, zoom, keyboard behavior, and coordinated views. Load for hover, focus, pinning, crosshairs, clipping, gesture state, or chart-table coordination."
- id: "@tanstack/charts#compose-marks-and-views"
  run: "pnpm exec intent load @tanstack/charts#compose-marks-and-views"
  for: "Translate semantic encodings into TanStack Charts marks, layers, annotations, facets, and coordinated views. Load when choosing marks, combining layers, assigning interaction-point ownership, or deciding whether a custom mark is justified."
- id: "@tanstack/charts#configure-scales-guides-color"
  run: "pnpm exec intent load @tanstack/charts#configure-scales-guides-color"
  for: "Configure TanStack Charts domains, scale factories, axes, margins, legends, grouping, and paint without taking ownership of responsive ranges. Load for blank geometry, scale inference, color semantics, shared domains, ticks, labels, or guide layout."
- id: "@tanstack/charts#coordinate-charts-with-tanstack"
  run: "pnpm exec intent load @tanstack/charts#coordinate-charts-with-tanstack"
  for: "Coordinate TanStack Charts with TanStack Table data grids, TanStack DB live queries and sync engines, TanStack Query server state, Store, Router, Virtual, Pacer, Start, and Form without duplicating ownership. Load for chart-grid linking, shared filtering or selection, live synchronized data, optimistic updates, URL-restorable chart state, virtualized detail views, paced streams, or dashboard-wide state."
- id: "@tanstack/charts#debug-and-verify-charts"
  run: "pnpm exec intent load @tanstack/charts#debug-and-verify-charts"
  for: "Diagnose TanStack Charts type, data, scale, geometry, focus, lifecycle, bundle, and performance failures with scenario-level evidence. Load for blank or clipped charts, misleading output, unsafe casts, migration parity, packed-package checks, or regressions."
- id: "@tanstack/charts#design-a-chart"
  run: "pnpm exec intent load @tanstack/charts#design-a-chart"
  for: "Choose an honest visualization from a user story, metric, comparison, projection, target, or explanatory goal before selecting TanStack Charts marks. Load whenever a user asks to graph, chart, visualize, compare, forecast, project, explain, or communicate data."
- id: "@tanstack/charts#design-responsive-charts"
  run: "pnpm exec intent load @tanstack/charts#design-responsive-charts"
  for: "Make TanStack Charts adapt to measured containers, information priority, guide margins, SSR initial width, and final plot bounds. Load for narrow dashboards, overflow, label density, responsive topology, or pixel-space layouts."
- id: "@tanstack/charts#prepare-chart-data"
  run: "pnpm exec intent load @tanstack/charts#prepare-chart-data"
  for: "Order, aggregate, derive, and transform application rows for TanStack Charts while preserving semantic units and lineage. Load for stacks, bins, groups, rolling windows, ranks, regression, hierarchy, missing values, or reactive transform work."
- id: "@tanstack/charts#ship-accessible-charts"
  run: "pnpm exec intent load @tanstack/charts#ship-accessible-charts"
  for: "Ship TanStack Charts with meaningful accessibility, deterministic SSR and hydration, correct adapter lifecycle, renderer and export choices, exact package subpaths, and explicit React Native validation."
- id: "@tanstack/charts#update-and-animate-charts"
  run: "pnpm exec intent load @tanstack/charts#update-and-animate-charts"
  for: "Update TanStack Charts through stable definition and datum identity, configure SVG motion, and preserve correctness during resize, interruption, streaming, and rolling windows. Load for reactive data, animation, reordering, enter/exit, or stale interaction state."
- id: "@tanstack/hotkeys#app-hotkeys"
  run: "pnpm exec intent load @tanstack/hotkeys#app-hotkeys"
  for: "Use when an app built with TanStack Hotkeys needs a keyboard shortcut cheat sheet or help dialog, a command palette whose commands may have shortcuts, a settings screen where users rebind, unbind, or reset shortcuts, recording the shortcut a user presses, conflict checks between shortcuts, or saving custom shortcuts to storage."
- id: "@tanstack/hotkeys#hotkeys-core"
  run: "pnpm exec intent load @tanstack/hotkeys#hotkeys-core"
  for: "Use when adding, fixing, or reviewing keyboard shortcuts with TanStack Hotkeys: replacing keydown listeners or another shortcut library, deciding when a hotkey works (enabled, scopes, targets), dialogs that own the keyboard, sequences, or testing hotkeys. Load the framework adapter's skill with it."
- id: "@tanstack/react-hotkeys#react-hotkeys"
  run: "pnpm exec intent load @tanstack/react-hotkeys#react-hotkeys"
  for: "Use when adding or fixing keyboard shortcuts in a React app with @tanstack/react-hotkeys: useHotkey and useHotkeys, refs as targets, HotkeysProvider defaults and dialog scopes, app hotkey hooks, recorders, held-key and hint hooks, or replacing useEffect keydown listeners and other React shortcut libraries."
- id: "@tanstack/react-router#compositions/router-query"
  run: "pnpm exec intent load @tanstack/react-router#compositions/router-query"
  for: "Integrating TanStack Router with TanStack Query: queryClient in router context, static queries and fire-and-forget queries in loaders, useSuspenseQuery in components, defaultPreloadStaleTime: 0, setupRouterSsrQueryIntegration for SSR dehydration/hydration and streaming, per-request QueryClient isolation."
- id: "@tanstack/react-router#react-router"
  run: "pnpm exec intent load @tanstack/react-router#react-router"
  for: "React bindings for TanStack Router: RouterProvider, useRouter, useRouterState, useMatch, useMatches, useLocation, useSearch, useParams, useNavigate, useLoaderData, useLoaderDeps, useRouteContext, useBlocker, useCanGoBack, Link, Navigate, Outlet, CatchBoundary, ErrorComponent. React-specific patterns for hooks, providers, SSR hydration, and createLink with forwardRef."
- id: "@tanstack/react-start#react-start"
  run: "pnpm exec intent load @tanstack/react-start#react-start"
  for: "React bindings for TanStack Start: createStart, StartClient, StartServer, React-specific imports, re-exports from @tanstack/react-router, full project setup with React, useServerFn hook."
- id: "@tanstack/react-start#react-start/server-components"
  run: "pnpm exec intent load @tanstack/react-start#react-start/server-components"
  for: "Implement, review, debug, and refactor TanStack Start React Server Components in React 19 apps. Use when tasks mention @tanstack/react-start/rsc, renderServerComponent, createCompositeComponent, CompositeComponent, renderToReadableStream, createFromReadableStream, createFromFetch, Composite Components, React Flight streams, loader or query owned RSC caching, router.invalidate, structuralSharing: false, selective SSR, stale names like renderRsc or .validator, or migration from Next App Router RSC patterns. Do not use for generic SSR or non-TanStack RSC frameworks except brief comparison."
- id: "@tanstack/react-table#getting-started"
  run: "pnpm exec intent load @tanstack/react-table#getting-started"
  for: "Create and render Table v9 with the react adapter. Route reusable createTableHook components, Query and Virtual integration, and framework setup; use table-state for reactive ownership."
- id: "@tanstack/react-table#table-state"
  run: "pnpm exec intent load @tanstack/react-table#table-state"
  for: "Read and control Table v9 state in react. Use for tracked reads, subscriptions, controlled slices, and framework-specific reactive boundaries."
- id: "@tanstack/router-core#router-core"
  run: "pnpm exec intent load @tanstack/router-core#router-core"
  for: "Framework-agnostic core concepts for TanStack Router: route trees, createRouter, createRoute, createRootRoute, createRootRouteWithContext, addChildren, Register type declaration, route matching, route sorting, file naming conventions. Entry point for all router skills."
- id: "@tanstack/router-core#router-core/auth-and-guards"
  run: "pnpm exec intent load @tanstack/router-core#router-core/auth-and-guards"
  for: "Route protection with beforeLoad, redirect()/throw redirect(), isRedirect helper, authenticated layout routes (_authenticated), non-redirect auth (inline login), RBAC with roles and permissions, auth provider integration (Auth0, Clerk, Supabase), router context for auth state."
- id: "@tanstack/router-core#router-core/code-splitting"
  run: "pnpm exec intent load @tanstack/router-core#router-core/code-splitting"
  for: "Automatic code splitting (autoCodeSplitting), .lazy.tsx convention, createLazyFileRoute, createLazyRoute, lazyRouteComponent, getRouteApi for typed hooks in split files, codeSplitGroupings per-route override, splitBehavior programmatic config, critical vs non-critical properties."
- id: "@tanstack/router-core#router-core/data-loading"
  run: "pnpm exec intent load @tanstack/router-core#router-core/data-loading"
  for: "Route loader option, loaderDeps for cache keys, staleTime/gcTime/ defaultPreloadStaleTime SWR caching, pendingComponent/pendingMs/ pendingMinMs, errorComponent/onError/onCatch, beforeLoad, router context and createRootRouteWithContext DI pattern, router.invalidate, Await component, deferred data loading with unawaited promises."
- id: "@tanstack/router-core#router-core/navigation"
  run: "pnpm exec intent load @tanstack/router-core#router-core/navigation"
  for: "Link component, useNavigate, Navigate component, router.navigate, ToOptions/NavigateOptions/LinkOptions, from/to relative navigation, activeOptions/activeProps, preloading (intent/viewport/render), preloadDelay, navigation blocking (useBlocker, Block), createLink, linkOptions helper, scroll restoration, MatchRoute."
- id: "@tanstack/router-core#router-core/not-found-and-errors"
  run: "pnpm exec intent load @tanstack/router-core#router-core/not-found-and-errors"
  for: "notFound() function, notFoundComponent, defaultNotFoundComponent, notFoundMode (fuzzy/root), errorComponent, CatchBoundary, CatchNotFound, isNotFound, NotFoundRoute (deprecated), route masking (mask option, createRouteMask, unmaskOnReload)."
- id: "@tanstack/router-core#router-core/path-params"
  run: "pnpm exec intent load @tanstack/router-core#router-core/path-params"
  for: "Dynamic path segments ($paramName), splat routes ($ / _splat), optional params ({-$paramName}), prefix/suffix patterns ({$param}.ext), useParams, params.parse/stringify, pathParamsAllowedCharacters, i18n locale patterns."
- id: "@tanstack/router-core#router-core/search-params"
  run: "pnpm exec intent load @tanstack/router-core#router-core/search-params"
  for: "validateSearch, search param validation with Zod/Valibot/ArkType adapters, fallback(), search middlewares (retainSearchParams, stripSearchParams), custom serialization (parseSearch, stringifySearch), search param inheritance, loaderDeps for cache keys, reading and writing search params."
- id: "@tanstack/router-core#router-core/ssr"
  run: "pnpm exec intent load @tanstack/router-core#router-core/ssr"
  for: "Non-streaming and streaming SSR, RouterClient/RouterServer, renderRouterToString/renderRouterToStream, createRequestHandler, defaultRenderHandler/defaultStreamHandler, HeadContent/Scripts components, head route option (meta/links/styles/scripts), ScriptOnce, automatic loader dehydration/hydration, memory history on server, data serialization, document head management."
- id: "@tanstack/router-core#router-core/type-safety"
  run: "pnpm exec intent load @tanstack/router-core#router-core/type-safety"
  for: "Full type inference philosophy (never cast, never annotate inferred values), Register module declaration, from narrowing on hooks and Link, strict:false for shared components, getRouteApi for code-split typed access, addChildren with object syntax for TS perf, LinkProps and ValidateLinkOptions type utilities, as const satisfies pattern."
- id: "@tanstack/router-plugin#router-plugin"
  run: "pnpm exec intent load @tanstack/router-plugin#router-plugin"
  for: "TanStack Router bundler plugin for route generation and automatic code splitting. Supports Vite, Webpack, Rspack, and esbuild. Configures autoCodeSplitting, routesDirectory, target framework, and code split groupings."
- id: "@tanstack/start-client-core#start-core"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core"
  for: "Core overview for TanStack Start: tanstackStart() Vite plugin, getRouter() factory, root route document shell (HeadContent, Scripts, Outlet), client/server entry points, routeTree.gen.ts, tsconfig configuration. Entry point for all Start skills."
- id: "@tanstack/start-client-core#start-core/auth-server-primitives"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/auth-server-primitives"
  for: "Server-side authentication primitives for TanStack Start: session cookies (HttpOnly, Secure, SameSite, __Host- prefix), session read/issue/destroy via createServerFn and middleware, OAuth authorization-code flow with state and PKCE, password-reset enumeration defense, CSRF for non-GET RPCs, rate limiting auth endpoints, session rotation on privilege change. Pairs with router-core/auth-and-guards for the routing side."
- id: "@tanstack/start-client-core#start-core/deployment"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/deployment"
  for: "Deploy to Cloudflare Workers, Netlify, Vercel, Node.js/Docker, Bun, Railway. Selective SSR (ssr option per route), SPA mode, static prerendering, ISR with Cache-Control headers, SEO and head management."
- id: "@tanstack/start-client-core#start-core/execution-model"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/execution-model"
  for: "Isomorphic-by-default principle, environment boundary functions (createServerFn, createServerOnlyFn, createClientOnlyFn, createIsomorphicFn), ClientOnly component, useHydrated hook, import protection, dead code elimination, environment variable safety (VITE_ prefix, process.env)."
- id: "@tanstack/start-client-core#start-core/middleware"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/middleware"
  for: "createMiddleware, request middleware (.server only), server function middleware (.client + .server), context passing via next({ context }), sendContext for client-server transfer, global middleware via createStart in src/start.ts, middleware factories, method order enforcement, fetch override precedence."
- id: "@tanstack/start-client-core#start-core/server-functions"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/server-functions"
  for: "createServerFn (GET/POST), validator (Zod or function), useServerFn hook, server context utilities (getRequest, getRequestHeader, setResponseHeader, setResponseStatus), error handling (throw errors, redirect, notFound), streaming, FormData handling, file organization (.functions.ts, .server.ts)."
- id: "@tanstack/start-client-core#start-core/server-routes"
  run: "pnpm exec intent load @tanstack/start-client-core#start-core/server-routes"
  for: "Server-side API endpoints using the server property on createFileRoute, HTTP method handlers (GET, POST, PUT, DELETE), createHandlers for per-handler middleware, handler context (request, params, context), request body parsing, response helpers, file naming for API routes."
- id: "@tanstack/start-server-core#start-server-core"
  run: "pnpm exec intent load @tanstack/start-server-core#start-server-core"
  for: "Server-side runtime for TanStack Start: createStartHandler, request/response utilities (getRequest, setResponseHeader, setCookie, getCookie, appendResponseHeader), three-phase request handling, AsyncLocalStorage context."
- id: "@tanstack/table-core#core"
  run: "pnpm exec intent load @tanstack/table-core#core"
  for: "Use TanStack Table v9 core architecture, stable data and columns, and inferred types. Route setup, missing APIs, row models, state, features, and framework-specific work."
- id: "@tanstack/table-core#custom-features"
  run: "pnpm exec intent load @tanstack/table-core#custom-features"
  for: "Implement a Table v9 plugin when built-ins and typed meta are insufficient. Covers FeatureMaps, runtime lifecycle hooks, prototypes, and a complete checked example."
- id: "@tanstack/table-core#table-features"
  run: "pnpm exec intent load @tanstack/table-core#table-features"
  for: "Add or debug Table v9 features: registration, row-model slots, prerequisites, sorting, filtering, pagination, selection, spanning, and column layout. Read only task-relevant feature references."
- id: "@tanstack/table-core#table-state"
  run: "pnpm exec intent load @tanstack/table-core#table-state"
  for: "Choose Table v9 state ownership, atoms, initialization, updates, and resets. Load for controlled slices or state coordination; use the adapter state skill for reactive reads."

<!-- intent-skills:end -->

# Repository agent guide

These instructions apply across the repository. A closer `AGENTS.md` takes precedence in its
subtree.

AqMoney is an open-source web client for [ZenMoney](https://zenmoney.ru) users: accounts,
transactions, budgets, analytics, and a savings view the existing clients lack. Read
[`README.md`](README.md) for the product, [`DESIGN.md`](DESIGN.md) before any visual work, and
[`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a PR.

## Layout

- `apps/web` is the TanStack Start application (`@aqmoney/web`), deployed as one Cloudflare
  Worker. Its app pages are a prerendered shell served as static assets; its server code is
  `src/server.ts`, which renders the landing page, and `src/routes/api/`.
- `apps/server` is the AqMoney server (`@aqmoney/server`): Effect and Drizzle on SQLite. Ours is a
  Cloudflare Worker with a Durable Object; it also runs on Node for self-hosting. Its own
  [`AGENTS.md`](apps/server/AGENTS.md) replaces the TypeScript and React rules below for that
  package. Accounts are sealed on the client (`docs/internals/encryption.md`) and opened with an
  account key; the server holds encrypted entries and records it cannot read.
- `.repos/` holds read-only reference checkouts, ignored by git: Effect at the installed version
  and t3code, whose `apps/server` the server is modelled on. `vp run sync:repos` fetches them.
  Never edit or import from them.
- `apps/mobile` is the iPhone app (`@aqmoney/mobile`): Expo and React Native, its own screens over
  `packages/core` ([`docs/internals/mobile.md`](docs/internals/mobile.md)).
- `packages/core` is the app without a screen (`@aqmoney/core`): the ZenMoney replica and sync, the
  ledger and its totals, the drafts behind the forms, and the messages. It runs outside a browser, so
  it never touches `window`, `document` or a router. What a device provides comes through
  `src/platform.ts`, which an app sets before anything renders
  ([`docs/internals/core.md`](docs/internals/core.md)).
- `packages/engine` (`@aqmoney/engine`) is what an account is: ZenMoney's rules over its documents in memory, and the
  sealed entries they are kept as ([`docs/internals/encryption.md`](docs/internals/encryption.md)). It is Effect, in
  the style of [`apps/server/AGENTS.md`](apps/server/AGENTS.md), and runs in a browser, in Hermes and on Node, so it
  uses nothing only one of them has.
- `packages/mcp` (`@aqmoney/mcp`) is the tools an AI assistant has over an open account
  ([its docs](packages/mcp/docs/tools.md)). The server runs them for a request that carries the account key
  (`apps/server/src/mcp`, [`docs/operations/assistants.md`](docs/operations/assistants.md)).
- `packages/*` holds shared libraries. Create one only when a second consumer exists or the code
  must be testable without the app.
- `design/` holds the pen.dev source files. `DESIGN.md` is the written design system; the two must
  agree.
- `docs/` holds project documentation ([`docs/README.md`](docs/README.md)): `docs/internals/` for
  cross-cutting conventions and architectural constraints, and `docs/operations/` for deployment
  and runbooks. `docs/research/` stays local-only and ignored by git.
- `data/`, `.agents/` and `skills-lock.json` are local-only and ignored by git, except the
  project's own skills: `.agents/skills/release`, for releasing a version and refreshing the landing
  page and README pictures, and `.agents/skills/release-video`, for a short video of what a release
  changed.

## Before editing

- Treat the prompt as the specification, then verify assumptions against the repository.
- Inspect callers, tests, and adjacent implementations before changing code.
- Check `.agents/skills` and the Intent skill mappings below. Load the most specific skill that
  matches the task, and only that one unless the work spans separate concerns.
- Preserve unrelated worktree changes.

## Privacy

This app handles personal finance data. These rules are requirements. [`PRIVACY.md`](PRIVACY.md) tells
readers what follows from them, and what we cannot avoid. A change to what is kept, sent or erased, here or in the
settings of the hosting, changes that page, in all three of its languages, in the same PR. Write there what is
true today: no history, and nothing that is only planned.

- The sign-in (a ZenMoney token, or an AqMoney server's address and account key) and the cached
  copy of the data (for AqMoney, the sealed entries and place; for ZenMoney, the replica), with any
  saves made offline that are not yet sent, are kept in this browser's IndexedDB (`qaramoney-data`,
  `apps/web/src/shared/api/zenmoney/indexed-db.ts`), sealed by the app's lock
  (`packages/core/src/shared/lock`): only the device's Face ID, Touch ID or Windows Hello, or a password
  the reader chose for it, opens them, and neither leaves the device. Nothing is stored before there
  is a lock, and it cannot be turned off. Whatever else is the reader's own goes through the
  same storage (`LocalData`, or `privateStorage` for a small value), never straight into IndexedDB or
  localStorage. Signing out deletes everything on this device. Your finances leave the device only
  sealed with your account key for the AqMoney server you chose (or directly to ZenMoney when using
  ZenMoney) and the receipt call below. Importing a ZenMoney account into a new AqMoney account and
  Sync with ZenMoney in Settings (after a dry run the reader confirms) both run on the device
  (`packages/engine/src/zenmoney`) and send the ZenMoney token directly to `api.zenmoney.ru`, never
  to the AqMoney server. With Also write to ZenMoney on (off by default;
  `packages/core/src/shared/api/zenmoney/mirror.ts`), the ZenMoney token is also kept sealed in
  storage under `mirror`, and every push is sent to `api.zenmoney.ru` too, from the device. While
  it is on, the app's sync also runs Sync with ZenMoney with that token, at most every five minutes,
  and applies it without asking unless ZenMoney deleted something that is still here. Turning it off
  or signing out deletes the token. The one other place is the saved setup, only when the reader
  asks for it (Settings, Sync between devices, ZenMoney token): the ZenMoney token is sealed on the
  device with a key derived from the account key before being kept as a sealed record on the AqMoney
  server the reader chose, and signing in on another device reads it back. Do not store the ZenMoney
  token any other way.
- A passkey (`packages/core/src/connect/passkey.ts`, `apps/web/src/lib/passkey.ts`) signs in without the account key: the
  server keeps that key sealed by a secret only the passkey makes. The same secret may open the app's lock on the device.
  It is never stored, sent or logged.
- The QR code of an account key is a link with the key after the `#`, which a browser sends to no server. The app takes the
  key out of the address at once, and never writes one into it.
- The iPhone app keeps the same data on the phone (`apps/mobile/src/platform`): the sign-in, the
  ZenMoney token of Also write to ZenMoney, the link to a server, and the copy of the data with
  unsent saves are all sealed by the app's lock (`packages/core/src/shared/lock`) inside one SQLite
  file encrypted with a SQLCipher key in the Keychain. The secret behind Face ID or Touch ID also
  lives in the Keychain, and a face, a finger or the phone's passcode opens it.
  On upgrade from an earlier version, the old Keychain sign-in/mirror/sync items are read once so the
  lock can seal them, then deleted. Signing out deletes the sealed data, lock record, biometric
  secret, and any legacy Keychain items; the settings stay, as in a browser. Where a rule here says
  browser storage, on the phone it is this database. An export or a picked backup is a file only
  until it is shared or read, then it is deleted. The phone calls ZenMoney's receipt address itself,
  so nothing passes through our worker. Payments that Shortcuts hands over (Settings, Automation;
  off until the reader enables it) wait in the same SQLCipher file, without the notification's text,
  along with remembered card-to-account links; Shortcuts sees only the names of the reader's own
  accounts while enabled. Signing out deletes all of them.
- An AI assistant that a reader connects sends the server their account key with each request to `/mcp`
  (`apps/server/src/mcp`). That route alone is ever given one. It opens the account for the length of the request, and
  nothing of the key or the data is stored, logged or kept between requests. On Cloudflare it runs in a Durable Object of
  its own, apart from the accounts' database.
- An AqMoney server looks a receipt up at its fiscal operator (`apps/server/src/receipts`), sending the
  till's registration, the receipt's number and its date from the QR code and nothing about the
  reader.
- The app's settings (`packages/core/src/shared/settings-sync`) sync through the reader's AqMoney server
  as sealed records encrypted with a key derived from the account key: automatically for an AqMoney
  account, and for ZenMoney only once the reader connects a server, whose address and account key
  are then kept sealed in storage under `sync`.
  The reader picks which groups each device syncs. One of them is what they mark on Events and
  Subscriptions: names, days, payees and the ids of transactions, never the transactions. It is kept sealed
  with the open account's data, and signing out deletes it there. The settings of how the app looks stay
  in localStorage unsealed: they may hold ids of accounts, never a name, a payee or an amount.
- What the reader tries on Projections (the what-if events),
  and on a phone the monthly spending typed under Living without income, stays on this device, sealed with the
  open account's data (`projection` in `packages/core/src/lib/device-preferences.ts`). It is not
  synced and never in the URL, and signing out deletes it.
- The demo neither shows nor changes what is kept for the reader's own account: what is tried and marked there, and which
  of its accounts are chosen, stays in memory.
- The service worker (`apps/web/src/sw.js`) caches only the app's own static files, never an API
  response or finance data, and signing out deletes its caches. See
  [`docs/internals/pwa.md`](docs/internals/pwa.md).
- A payee's logo is its website's icon, loaded from Google's favicon service
  (`apps/web/src/components/merchant-glyph.tsx`). The request names that website's domain, read
  from the payee's name or bank wording, and nothing else: no amount, account, date or referrer.
  Send no other part of the data to a third party this way.
- Finance data and tokens stay on the device and with the server the reader chose (sealed with the
  account key for AqMoney). Nothing in this repository sends them to a log, an analytics service, or
  an error tracker. The one exception to "nothing reaches the app's worker" is the ZenMoney receipt
  call, `POST /api/receipt` (`apps/web/src/routes/api/receipt`): ZenMoney does not allow it from
  browsers (CORS), so the app's worker forwards the user's token and the receipt's QR text to one
  fixed ZenMoney URL. They pass through and are never stored or logged (observability off). Add a
  server route only for a call that cannot be made from the browser, and keep it to the same rules.
- Never commit real finance data, tokens, or screenshots of a real account. `data/` and
  `*.snapshot.json` are ignored for this reason. Fixtures are synthetic.
- Use the ZenMoney demo account for manual checks and screenshots.

## Engineering rules

- Keep it simple. Do not add abstractions, configuration, dependencies, or fallback paths for
  hypothetical future needs.
- Make the smallest complete change at the owner of the behavior. Fix shared causes instead of
  patching each symptom.
- Make durable decisions. Do not add a temporary path that is meant to be replaced later.
- Do not preserve backward compatibility unless the task requires it. Remove obsolete paths
  instead of adding compatibility layers.
- Prefer established project dependencies, then platform features. Explain any new dependency.
- Comment intent, constraints, and non-obvious behavior. Update nearby comments when their
  assumptions change.
- Keep tests focused on behavior. Do not add tests for deletions or for the framework.
- Do not add fake controls, placeholder behavior, AI attribution, generated-by footers, or
  co-author trailers.

## TypeScript and React

- Keep TypeScript strict and prefer inferred types. `any` and unchecked casts are not acceptable.
  Validate external data with zod at the boundary and infer the types from the schema.
- Routes are file-based TanStack Router routes under `apps/web/src/routes`. Validate search params
  with `validateSearch`. Filters, periods, and selections that a user would expect to share or
  restore live in the URL.
- Routes are folder-driven. Every route is a folder with an `index.tsx`, its own `-components/`,
  and `-lib/` when it has pure helpers, such as `routes/(app)/transactions/index.tsx`. A layout or
  group keeps its `route.tsx` inside its folder. Only `routes/__root.tsx` and the top-level
  `routes/index.tsx` stay flat files; there are no other flat `name.tsx` routes and no sibling
  `-name/` folders.
- TanStack DB owns the ZenMoney replica: one collection per entity, fed by the sync engine in
  `packages/core/src/shared/api/zenmoney/replica.ts`. Read it through the entity hooks, which share one
  list per collection (`rows.ts`; no live query of your own), and save through the engine, which makes each save a DB
  transaction. Wrap what goes through every transaction in `shared` (`lib/shared.ts`), not `useMemo`. TanStack Query owns the other server
  state (sync status, receipts, rates). TanStack Store is for client state that outlives a
  component and is not in the URL. Do not copy collection or query data into a store.
- TanStack Form with shadcn `Field` primitives for forms. TanStack Table for tabular data.
  TanStack Charts for charts. TanStack Hotkeys for shortcuts; no ad-hoc `keydown` listeners.
- App pages never render on the server: the build prerenders one shell and Cloudflare serves it
  for every page, so only `/` and `/api/*` run the worker. The landing page (`/`) is the one page
  the worker renders, in the reader's language; it reads nothing but the locale cookie and holds
  no finance data. Work a browser cannot do is a server route under `routes/api/`, under the
  privacy rules above. Server functions are not used.
- Import from `#/` for a package's own source, with the file's extension, and from
  `@aqmoney/core/…` for core. Import Vite and test APIs from `vite-plus`, not `vite` or
  `vitest`.

- `apps/mobile` replaces the web rules above where they name TanStack Router, Form, Table, Charts,
  Hotkeys, Tailwind or shadcn: see [`docs/internals/mobile.md`](docs/internals/mobile.md).

## Money

- All money arithmetic goes through one module. No ad-hoc float math in components.
- An amount always travels with its currency. Converting to another currency is explicit, names
  the rate date, and is never silently summed with unconverted amounts.
- A transfer is not income or an expense. Totals that mix them are bugs.

## i18n

- Paraglide JS. Messages live in `packages/core/messages/en.json`, `ru.json` and `kk.json`. Every user-facing
  string is a message.
- Keys are flat snake_case, such as `account_balance_label`. No nesting.
- Add each message to all three files in the same change. Write Russian and Kazakh as a native
  speaker would, not word for word.
- Call messages as `m.key()` from `@aqmoney/core/shared/i18n/messages.js` (`#/shared/…` inside core). That directory is generated by the
  Vite plugin and by the `prepare` script that `vp install` runs; never edit or commit it. After
  changing messages without `vp dev` running, run `vp install` so `vp check` sees the new keys.
- No locale in the URL and no locale routes. The locale comes from the stored choice (the
  `PARAGLIDE_LOCALE` cookie, so the worker can render the landing page in it), then the browser
  languages, then English. Switch it with `changeLocale` from `@aqmoney/core/lib/locale.ts`, which
  re-renders in place without a reload.

## UI

- [`DESIGN.md`](DESIGN.md) is the source of truth for colour, type, spacing, and component
  behaviour. Implementation rules for primitives, styles, slot composition, icons, focus, and
  `/ui-kit` live in [`docs/internals/web-ui.md`](docs/internals/web-ui.md).
- Controls come from `apps/web/src/components/ui` (shadcn/ui on Base UI, `base-maia`, preset
  `bbWTBFw`: Inter, with Ionicons in place of its Phosphor icons) and own their look: pick a `variant` or `size`, never restyle
  with `className` (reserve `className` at call sites for layout).
- Style with Tailwind classes and semantic tokens (`@variant dark` in `styles.css`, no `dark:`
  colour overrides in components, no static `style={{}}`).
- Build UI as small compound slots (`row.tsx`, `page.tsx`, `stat.tsx`) and keep navigation at the
  call site. Add new primitives or product components to `/ui-kit`.

## Documentation

Most code changes do not need a doc update.

- `docs/internals/` is for architectural decisions, cross-cutting constraints, and conventions that
  reading a single source file does not show. Do not catalog files, enumerate fields, or narrate
  control flow that lives in code.
- `docs/operations/` holds setup, deployment, and maintainer runbooks.
- Keep local reasoning in a short nearby code comment; put it in `docs/internals/` only when it
  spans components. Update or remove stale docs when a documented rule changes.

## Pull requests

[`CONTRIBUTING.md`](CONTRIBUTING.md) is binding. These rules are the ones PRs most often break:

- The description uses the template's `## Problem`, `## Change` and `## Verification` headings,
  in short, plain sentences. Set it with `gh pr create --body-file` or `gh pr edit --body-file`,
  one paragraph per line with no hard wraps. It never goes in the commit body: a commit message
  is a title and a few plain sentences wrapped at 72, with no headings or images.
- A PR that changes what a person sees carries images: before and after screenshots from the demo,
  in light and dark when both change. Push them to the `pr-assets` branch and link them, as
  `CONTRIBUTING.md` shows; never commit them to a code branch. Take them on the branch's preview
  (below) or a local build. "Could not upload" is not a reason to leave them out. No videos or
  recordings, and do not use the release-video skill for a PR.
- Every PR from this repository gets a Cloudflare preview at
  `https://<branch>-aqmoney.daca-service.workers.dev`, linked as its deployment and in a comment.
  Open the PR as a draft to get one early. Check the change there before asking for review.
- No AI attribution, "Created with…" line, or co-author trailer, even when a tool adds one by
  default.
- Fix a description that breaks these rules when you push to the PR again.

## Verification

Start with the narrowest relevant check and expand with risk. From the repository root:

- `vp check` formats, lints, and type-checks.
- `vp run -r test` runs tests in every package.
- `vp run -r build` builds every package.
- `vp run ready` runs all three.

If a required check cannot run, say why and name the remaining risk.

<!--VITE PLUS START-->

## Vite+

This project uses Vite+, a unified toolchain built on Vite, Rolldown, Vitest, tsdown, Oxlint,
Oxfmt, and Vite Task, behind one CLI called `vp`. Run `vp help` for commands and
`vp <command> --help` for one command. Docs are local at `node_modules/vite-plus/docs` or online
at https://viteplus.dev/guide/.

- `vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a
  `vite.config.ts` task. Scripts cannot override built-ins, so `vp dev` and `vp run dev` may do
  different things.
- From the root, `vp run dev` starts the web app. Use `vp -C apps/web <command>` to run a built-in
  against one package.
- Add and remove dependencies with `vp add` and `vp remove`. Shared versions live in the
  `catalog` in `pnpm-workspace.yaml`.
- Run TypeScript files with `vpx <file>`. Do not add `tsx` or `ts-node`.
- Lint, format, and task settings live in the root `vite.config.ts`. Use `lint.overrides` and
  `fmt.overrides` for per-package differences.
- Run `vp install` after pulling. If setup or the package manager misbehaves, run `vp env doctor`.

<!--VITE PLUS END-->
