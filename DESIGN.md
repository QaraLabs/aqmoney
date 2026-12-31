---
version: "alpha"
name: "AqMoney"
description: "Ink-black ledger with quiet neutrals, four money colors that each mean one thing, tabular numerals that never show a zero fraction, and charts you can hover."
colors:
  background: "#0B0B0C"
  surface: "#131315"
  surface-raised: "#1B1B1E"
  surface-high: "#232327"
  selected: "#2B2B30"
  segment: "#2B2B30"
  outline: "#26262A"
  outline-strong: "#3A3A40"
  on-surface: "#EDEDEB"
  on-surface-variant: "#8E8E93"
  on-surface-faint: "#5C5C61"
  primary: "#EDEDEB"
  on-primary: "#0B0B0C"
  brand: "#E9B949"
  income: "#4CC38A"
  negative: "#F2685F"
  caution: "#E9B949"
  savings: "#E9B949"
  transfer: "#6FA8DC"
colors-light:
  background: "#F4F4F2"
  surface: "#FFFFFF"
  surface-raised: "#EFEFED"
  surface-high: "#FFFFFF"
  selected: "#E4E4E0"
  segment: "#FFFFFF"
  outline: "#E6E6E3"
  outline-strong: "#CFCFCB"
  on-surface: "#111113"
  on-surface-variant: "#6B6B70"
  on-surface-faint: "#A0A0A5"
  primary: "#111113"
  on-primary: "#FFFFFF"
  brand: "#E9B949"
  income: "#1F9D63"
  negative: "#D93F36"
  caution: "#B7820F"
  savings: "#B7820F"
  transfer: "#3B7CC0"
typography:
  display:
    fontFamily: "Inter"
    fontSize: 40px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: -0.03em
  headline:
    fontFamily: "Inter"
    fontSize: 26px
    fontWeight: 500
    lineHeight: 1.24
    letterSpacing: -0.035em
  title:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: -0.015em
  body:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
  label:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
  amount:
    fontFamily: "Inter"
    fontFeatureSettings: "tnum"
rounded:
  cap: 6px
  control: 8px
  float: 10px
  panel: 14px
  full: 999px
spacing:
  unit: 4px
  row: 60px
  row-compact: 40px
  chip: 40px
  chip-sm: 28px
  control: 40px
  rail: 70px
  sidebar: 272px
  panel: 340px
  pane: 420px
  sheet: 520px
---

# AqMoney

> A ledger on black. Neutral surfaces, numbers set like a bank statement, and color spent only
> where money changes meaning: earned, lost, saved, moved.

"Aq" is Kazakh for white, the colour of a clean ledger page. The app is dark-first, with a light theme that keeps the same roles.
The pen.dev source is [`design/aqmoney.pen`](design/aqmoney.pen); its variables carry the same
names as the tokens above.

## What we take from the analogs, and what we fix

- **Zerro** has the visuals worth keeping: dark canvas, one soft panel,
  a balance sparkline behind every account. It has no savings breakdown, monthly-only exchange
  rates, and almost no keyboard.
- **Budgera** has the structure worth keeping: persistent accounts grouped by purpose, a
  month dashboard, an editor with expense, income, transfer and debt tabs. Its analytics stop at a
  category donut.
- **Copilot Money** keeps grouped accounts below navigation and pairs related charts on the dashboard.
  **Actual Budget** lines up group totals with individual balances. Both patterns keep the page in view.
- **Arcanis Capital** hangs a whole site on one strict set of columns, and **Midday** does it in the dark
  with one text weight and almost no colour. We take the strict edges and the restraint, and leave
  their ruled lines out: on a screen full of figures, lines are one more thing to read.
- **The savings question.** Money leaves a deposit, pays for something large, and
  comes back months later into another account in another currency. The Net worth screen is the
  product's reason to exist and gets the most design attention.

## Logo

The mark is a tört qulaq, the four-petal "four ears" of Kazakh ornament: four rounded petals that
meet at their points. The top-left and bottom-right petals are gold `#E9B949`, the other two the
text colour. The mark itself has no letters. In the app it stands without the name. Gold is the logo's one fixed colour and does not
change with the theme. Sources are in `design/logo/`.

- Seven quick taps on the name in the landing footer or the version in Settings → Account → About
  switch the displayed name between AqMoney and QaraAqsha. A pause over 800 ms starts the count
  again. Both targets keep their usual typography and show no hint. The choice stays in this
  browser and applies to the landing page, version line and tab titles. QaraAqsha puts
  the gold petals on the opposite diagonal. A small copy of the mark appears beside the name in
  the footer and version line so the switch is visible even when the header is out of view.
- In the app the mark sits at the top of the open sidebar, after the collapse control, with no tile behind it, 20px tall, level with the main zone's first line. It is a link home: the Overview with
  no filters, named for screen readers and focusable like any action. On the sign-in
  screen it is 36px tall above the title. The component's view box is the mark's own
  bounds, a square, so a height sizes the whole mark, and the gaps between the petals are open,
  so the mark reads on any surface.
- The app icon and favicon put the mark on a `#0B0B0C` tile: rounded for the browser tab,
  full-bleed square for touch icons, which the system masks itself.
- Favicon files live in `apps/web/public`: `favicon.ico` (32px), `icon.svg`,
  `apple-touch-icon.png` (180px), `icon-192.png`, `icon-512.png` and `manifest.webmanifest`.
  Regenerate all of them from `design/logo/` when the mark changes.

## Principles

1. **A number is never alone.** Every amount shows its currency. A converted total is a plain
   figure in the main currency; the rates behind it are in Settings.
2. **Transfers are not spending.** Income, expenses and transfers are three things with three
   treatments. No total mixes them.
3. **Color means one thing.** Green is money earned. Red is a negative balance or an overspend.
   Blue is money moving between your own accounts, putting it into savings included. Gold is
   money taken out of savings, the one move worth a second look; it is also the line of a
   savings account's value. Expenses are plain ink, because spending is the normal case and
   should not shout.
4. **Charts answer on hover.** Every chart has a crosshair and a tooltip with the exact figures and
   their breakdown. A chart that cannot be read exactly is decoration.
5. **Roomy, not loose.** One comfortable density across the app: 15px text, 60px rows of two lines, 40px
   controls. Space and alignment separate things, never a line, a box or a band of colour.
6. **Keyboard first.** Every action has a shortcut, shown next to the action.

## Layout

A sidebar and a page share the viewport.

- **Sidebar.** At 1024px and up, navigation and account filters share one 272px column on the
  window's own ground, with no line around it or in it. The collapse control is in the top left
  corner with the home mark after it, Search at the right end. Below are the screens in the reader's order.
  A page link is 40px tall with a 20px icon and 15px text. The
  open page sits on `surface-raised`, its icon in ink. Hover or keyboard focus reveals the shortcut.
  Below them accounts scroll independently, starting on the links' own edge. At the foot are two icons: sync on the left, Settings on the right.
  Its links are the same on every page. Below 1024px an Accounts item after the first page opens the sheet.
  The menu order also sets the command menu and digit shortcuts. A phone's bar is fixed.
- **New.** The one primary button, at the end of the header of Overview, Transactions, Net worth, Breakdown and
  Budget (`NewTransactionButton`, `N` anywhere). The icon rail has it as a plus, a phone at the end of its bar.
- **Sidebar width.** Dragging the open sidebar's right edge sets its width, 220px to 480px and at most 30% of
  the window. The edge is unmarked at rest; a 2px `faint` line shows while it is pointed at or
  dragged, `ring` on keyboard focus. Focused, the left and right arrows move it 16px; a double-click restores 272px. The width is remembered.
- **Folded sidebar.** Folding narrows the sidebar to 70px and hides its words: the names go to tooltips, the
  mark and Search go, and the accounts become icons. The collapse control and every page's icon stay on the same
  pixel, so a second press in the same place opens it again.
- **Icon rail.** At 640px to 1023px the same links have tooltips in a 70px column under the mark, on 48px
  buttons, and the accounts open in a sheet.
- **Arranging pages.** Right-click (press and hold on a touch screen) the sidebar, the accounts panel
  or an empty part of Overview, Breakdown, the month's budget or Net worth to choose what is
  there: a menu ticks each part on or off and stays open while you do, then "Change order…" and
  "Reset to default" (`components/layout-menu.tsx`). No page carries a button for it. On Overview
  the figures turn off one card at a time; the menu lists the page's own parts. A transaction, a
  category or an account keeps the menu of its own, and a text field the browser's. In the sidebar, Overview
  and Settings always stay, and hiding an item there changes nothing on a phone. A
  page with everything off says so and offers the default. "Change order…" opens a dialog with
  arrows rather than dragging, so it works by touch and keyboard alike. A page is one column in its order, and two related parts share a row in halves while they are neighbours (`components/page-blocks.tsx`). All of it is kept on the device and reaches a server only through
  settings sync (the Layout group): an AqMoney account, or ZenMoney with a server connected.
- **Accounts.** The list is on every page. With "Keep accounts on every page" off (Settings → Layout), it appears only on Overview and
  Transactions and the sidebar changes nothing else: it holds the links alone elsewhere. The sidebar toggle, `⌘B` and the command menu fold the whole sidebar to its icon
  rail and back. The choice is remembered. Below 1024px accounts open in a sheet.
  The strip holds one 48px button per account with its 32px
  logo or glyph, in the panel's groups and order, a short rule between groups and no titles or
  totals; the selected account sits on the `selected` square, and Debts
  show a person glyph per person. A button does what its row does. Right-clicking an account, in the list or
  the strip, offers "Use for new transactions", a tick for the same choice as Default account in
  Settings; a closed account or another member's has no such menu. Hover or
  focus opens a card to the right: the name and native balance, and for another currency a muted
  line with the converted amount and its rate date; a hidden group shows dots. The strip scrolls
  when the accounts do not fit. "Balance" on top is the total of in-balance accounts. The four standard groups are Cards and
  accounts, Savings, Debts and Loans. For repayments appears below Loans when a deposit or bank account is set aside
  for payments, with its own total. It stays in net worth and out of money in reach. Archived accounts stay in their group
  behind a "More accounts" / "Collapse" expander, each marked Archived, and count in neither the group total nor
  Balance. An open account ZenMoney keeps out of the balance (`inBalance: false`) stays in its place in its group, in
  every group, with a small muted minus-circle icon after its name (in the sidebar while the row is hovered) and no text; the tooltip and its label say it is
  not in Balance and is counted in the group total. The group total still counts it, so each total adds up the rows
  listed under it, and the marks account for the difference from Balance. Each group header is one line: the group's name in the muted `label` style, which is the
  button that folds the group (remembered on the device), and its
  converted total on the amounts' edge, muted like every group's, Savings too, and red when
  negative. The name never truncates: where the total does not fit
  beside it (a narrow sheet), the total takes a line of its own under it, on the same edge. In the
  sidebar the caret hangs in the margin before the name, so names, rows and page links start on one
  edge. It shows while the group is folded; on an open one it waits for hover or keyboard focus (always on touch). Debts
  shows owed to me / I owe in its header, and under "Owe me" and "I owe" sub-headings one row per
  person with the plain name and the amount; a person's row opens Transactions on their debt rows
  over all time (the Debt type and their name as filters). The sheet marks an account in a 32px slot with the
  bank's logo when ZenMoney has one for the account's company (ZenMoney's artwork, used with its
  permission), drawn bare at its own shape and 28px, with no circle or backing behind
  it and nothing cut away (on the dark surface the few near-black logos take a fine light
  outline, `--logo-halo`, so they read); cash, an account without a logo, a logo that fails to load and a person
  in Debts show a glyph by type, bare in muted ink (a piggy bank for savings), with no chip.
  The same mark stands for an account wherever it is listed. Then the name, and the native
  balance, on a 48px sheet row. The desktop sidebar has the same mark at 20px before the name, on a 36px row, 44px
  on touch screens. On desktop Balance is the size of the amounts under it, in plain ink where they
  are muted; on the sheet it is a headline figure. Selecting an account shows it alone:
  it is the Account filter (Filter bar), stored in the URL as `accounts`, kept by every screen and
  named in the filter bar under the header. Selecting the only selected one again clears it. Shift and a press, or the filter's menu, adds
  more accounts or takes one out, and the panel and its strip highlight every one. Balances and
  totals stay whole whatever is selected. A loan opens Transactions filtered to it over all time instead, as
  a person in Debts opens their rows: a loan moves a few
  times a month at most, so one month of another screen would be nearly empty.
  Net worth and Settings have no account filter, so there every account opens its transactions.
  The panel is read at a glance, so its rows and group totals are whole units in muted ink, with
  cents only under 100; Balance, the strip's cards and the editor are exact. Until the reader opens
  them, only Accounts is unfolded.
  The balance itself is a button of its own: it opens a dialog that sets the account to what it
  actually holds, either with an adjustment (an income or expense for the difference, dated
  today, with a category) or without one (the opening balance takes the difference; loans and
  deposits have no such choice). A hidden or archived account's balance is not a button. When the
  account is shared, the dialog also has a General / Personal switch, saved at once. A gear
  before the balance, shown while the row is hovered or holds focus and always on a touch screen,
  opens the account editor for its name, bank logo or symbol, inclusion
  in Balance, savings flag where applicable, and archive status.
  “Set aside for loan payments” excludes a deposit or standalone bank account from Balance and
  Savings. It appends “ - For repayments” in the current language to the account name, visible
  in both clients. Unchecking it removes the suffix. Manually recorded interest remains income
  and adds to the account, but stays outside the Savings interest figure.
  A separate one-way choice converts a deposit into a bank account. It explains that the rate
  and term are removed and the balance and transaction history stay intact.
  A card that holds several currencies is one account everywhere, though ZenMoney keeps an account
  per currency: "Super Card" and "Super Card - USD", joined by those names, so it is the same on
  every device and with any server. "Other currencies of this account" in the editor joins and
  separates them, and the name, Balance, savings and archive settings apply to all. Its row shows
  the total in its main currency, with no tooltip on it.
  The balance has a caret before it and unfolds a muted row per currency: the code in the glyph's
  slot, the currency's name, and its balance, which is set there. The row filters by every currency,
  a currency's row by that one alone. The strip's card lists the currencies under the total.
  In the sidebar and Accounts sheet, two or more deposits at the same bank share a row in Savings.
  Its name filters by all those deposits and its total in the main currency unfolds the individual
  deposit rows. Open and archived deposits have their own groups.
  "New account" is the last row of the panel and of a phone's sheet of accounts. Its dialog leads with what the
  account holds, large, then asks its type, currency, bank and name, and for a deposit or a loan its
  terms; left without a name it takes its bank's.
  Another
  member's personal account shows by name with "Personal account of …" under it, and opens
  nothing (`docs/internals/shared-access.md`). Settings → Members lists who shares the account, a
  row each with Main and You badges and, for the main user, reset-password and remove buttons.
- **Hiding balances.** Every group header has a compact eye toggle (28px) right after its name, so it stays
  under the pointer when the total turns into dots. It is shown while the header is hovered or holds keyboard focus, always while the group is hidden and always on
  a touch screen; unseen it keeps its place, so nothing moves when it appears. It is remembered on
  the device per group, with a shortcut: `⇧A` Accounts, `⇧H` Savings, `⇧D`
  Debts, `⇧L` Loans and `⇧R` For repayments, named in its tooltip, the command menu and Settings. A hidden group's total and every balance in it, archived ones included,
  are replaced with dots in the panel, the strip's cards and the sheet, and wherever an account's
  balance is stated outright (the editor's "After this"); transaction amounts stay. Hiding
  Accounts also hides Balance. Savings goes further: hidden, every savings figure is dots
  everywhere in the app, including chart tooltips and both sides of a transfer in its sheets.
  The change pill turns neutral, since its colour says the sign. Net worth
  omits the change percentage, account share and deposit rate while hidden. Its tooltip shows the shortcut.
  In a chart that sets groups side by side (net worth, balance history), a
  hidden group is not drawn: it is left out of the stack and of the axis's range, since its height
  or the scale it sets would give away what the dots hide, and its legend chip shows an eye-slash
  and cannot turn it on until the group is shown. Its tooltip line is dots, and so is any total
  that includes it (net worth). Balance history keeps a hidden group's card and rows, with dots
  for figures and empty plots, so the page does not move. Savings' staircase is the exception: it
  is about savings alone, so it keeps its shape and makes every figure and axis label dots.
- **Main zone.** One purpose per screen. The shell is exactly the viewport: the sidebar and the
  panel never move, the document never scrolls, and only the screen's page scrolls, inside
  its panel (The grid, below). The page header holds
  only controls that change the whole page (a period, a side); a control that changes one card
  lives in that section's header, at the end of its title row, `sm` in size, on one line on a phone
  too. A detail (a transaction, an account) opens in a
  second panel on the right, 420px, 8px from the first (`Pane`), without leaving the list. Over any other screen the editor is a 520px sheet from the
  right, wider than the pane since it covers the screen rather than sharing it. On narrow screens
  the panel becomes a sheet; on phones the transaction editor takes the whole screen, and a
  plan's rises as a bottom sheet, at most 94% of it. On phones the transaction's account picker also opens
  from the bottom, with a scrollable list and a close button.
- **Phones (below 640px).** The phone layout has the iPhone app's places and the web's own look: the same three screens, what
  each opens with and what a press does, on a flat page with a plain bar. Nothing floats, and there is no glass.
  The sidebar becomes a bar along the bottom (`PhoneBar`): Home, Budget and Breakdown, an icon over its name each, the open
  one in full ink with its icon filled, and at the end a round button for a new transaction (`Button`, `bar`, `bar-action`),
  so adding is one tap from anywhere; a receipt is scanned from its Payee row. Home stays lit on an account's page, Budget on
  Unplanned, and the screens the bar does not hold light none.
  The bar clears the home indicator (`env(safe-area-inset-bottom)`, with `viewport-fit=cover`), and toasts stand over it. The
  page clears the notch, and the shell is `100dvh`, so it survives the browser's collapsing toolbar. The command menu and sync
  stay off it: a phone has no keyboard to drive the menu, and sync is in Settings. Key caps are not shown in the phone layout or
  on a touch-first device. The demo note is one line: "Demo data" and "Leave".
- **Home on a phone.** `/transactions` (`HomeHead` over the list), and `/overview` leads there. The Balance is the page's
  one large figure (`type-hero`, which gets smaller for a long one); a press opens every account in a sheet from the bottom
  (`AccountsSheet`): the everyday ones, then Savings, Loans, Debts and Reserves as groups folded to their totals, with the
  accounts report and New account. Under the balance the everyday accounts are a row of circles with their whole amounts,
  each narrowing the list to itself, and again to all of them. Then what is planned next, on a page of a calendar, with how
  many were missed: the way to Schedule. The period is the first of the filter pills. All of it scrolls away with the list.
- **An account's page.** Home narrowed to one account (or one joined card): a way back in the mark's place, the account's
  name with a pencil, which opens its settings, and its balance, which a press sets. The other circles step back. The filters
  leave the account out, and debts, which stand on people, have no page.
- **The phone page.** Each screen is a `Page` (`components/page.tsx`) from side to side. Its sections stand on the page itself,
  32px apart, their titles at 18px: no cards, as on a wide screen. The three main screens have one header: the mark, then the
  filter button and Settings (`PhoneMark`, `SettingsLink`); the bar already names the screen, so its name is for screen readers
  only. Breakdown has its period there too ("Dec 2026"), and Budget picks the month on the bars under its chart. Any other
  screen has an arrow and its name, back to where it was opened
  from, or to its parent (`PageBack`). The header stays while the page scrolls, and what goes under it fades out.
  The filter bar waits behind its button, which carries a brand dot while a filter is on and opens the
  bar under the header (`useFiltersToggle`); a link that comes with filters shows it. A row of
  switches that does not fit scrolls sideways instead of wrapping (`ScrollRow`): it starts on the
  edge, bleeds to the screen's edge so the next switch peeks in, fades over that
  bleed, snaps to a switch and draws no scrollbar. Chart legends scroll the same way inside their
  card, at every width.
  Three stats on one surface sit one per line, label left and figure right; four sit two to a
  row. Stat cards stack one per line. A sheet from the bottom has round corners and leaves a strip of the page over it.
  A screen starts at its top, and comes back where it was left.
- **The phone step of the scale.** One step tighter for text, roomier for the thumb, set in tokens, not per screen: a 16px
  gutter (40px from `sm`), rows 60px and compact rows 44px (`--spacing-row`), controls 36px and
  small controls 32px with 14px labels (`--spacing-control`, `type-control`), the headline 20px,
  the display 28px, body and label unchanged; fields keep 16px text so iOS does not zoom.
  Totals that sit in a line on wide screens become equal columns, label over figure.
- **Demo.** The demo shows a slim note above the main zone, on every screen, with a way to leave
  it. The demo data is made up and kept in memory only.
- **App updates.** If an edit postpones the reload, a note above the main zone offers Reload.
  While a dialog or sheet is open, the note appears after it closes.

### The grid

One soft panel on a dark window, in both themes. Inside it nothing is boxed, ruled or banded: what
belongs together lines up, and space does the rest.

- **The panel.** A screen is a panel (`Page`) on `surface`, 12px corners, 8px from the window's edges and
  the sidebar. A pane is a second panel 8px beside it (`Pane`). On a phone the panel is the screen.
- **The column.** The content is centred in its panel and 60rem wide on every screen, so nothing shifts between them. Only a table takes
  the full width: advanced Transactions and the year's budget (`width` on `Page`). The gutter is 40px, 16px on a phone.
- **One edge.** The title, every control, every section title and every icon start on the column's left edge;
  every amount, action and chart end on its right. A row's hover, selection and focus fill hangs 12px outside both
  (`list-bleed`), so the text itself never moves in.
- **One column.** Sections stand under one another in the order the page lists them. Parts of one section may
  stand side by side: a ring and its list, a budget row's bar and its sums, Settings' list and its open section. The
  pair of sections in halves is Overview's Transactions and Coming up (`pairs` in `page-blocks.tsx`).
- **Space.** 48px between columns, 40px between sections, 16px from a section's title to its content.
- **Sections.** A section (`Card`) is a title and its content, with no surface of its own. One with a chart and
  figures has the chart on the left and the figures on the right (`StatRows`), one over the other where it is
  narrow. Its rows show whole and the page scrolls. The exceptions are Overview's Transactions and
  Coming up, which scroll in a `ScrollBox` of one height, its cut end faded.
- **Words.** A section or a setting gets a description only for something its name leaves out and the reader
  would act on: a consequence, a cost, where data goes. Never one that repeats the name or the control.
- **Lists.** Rows with no line between them. A day or group heading is muted, with its totals on the
  amounts' edge and space above it. A row's details are its second line, under the title.

Selection uses `selected`; hover is the translucent `wash`, lighter than the selection. Lines are left to
what cannot be read without them: a chart's grid, the year's budget table, a menu's divider.
`outline-strong` is for field borders.

The theme is the reader's choice of system, dark or light, remembered on the device and applied
before the first paint. Dark is the design's first theme; light keeps every role.

## Navigation and history

The browser's own navigation works everywhere: Back and Forward, their shortcuts, the trackpad's
two-finger swipe, a phone's edge swipe, a mouse's side buttons, reload, a link opened in a new
tab, a copied URL. The policy lives in one place, the history the router writes through
(`lib/navigation.ts`), so call sites only link and navigate.

- **Screens push.** The sidebar, the phone bar, the palette, Option and a digit, the logo:
  each move is an entry, and Back returns to the screen before.
- **A detail pushes when it opens.** An open transaction (`open`, new or a copy), the day picked
  on the Overview chart (`day`) and a transaction opened from its list, a savings figure's sheet (`bucket`) or an account's (`open`) on Net worth, an event (`plan`) on Projections, a category or payee
  open in its editor (`open` on Categories and Payees). Switching to
  another one replaces it, so Back closes the detail rather than stepping through each one.
  Closing it with its × or Esc steps back when the entry before is this screen without it (so
  Forward reopens it and nothing repeats); otherwise, as after opening a shared link, it replaces.
- **Overlays are entries too.** The accounts sheet, the command palette and a new
  transaction started off the Transactions screen (`N`, the palette, an empty state: the editor as
  a sheet over that screen) add an entry with the same URL: Back closes them before it leaves the screen, and Esc, × or a click
  outside step back. Going somewhere from one replaces it, so Back never reopens it. Menus,
  popovers and confirmation dialogs hold no history: Esc and a click outside close them, and Back
  leaves the screen with them.
- **A phone's arrow steps back** when the entry before is another screen of this page load, and otherwise follows
  its link to the parent (`stepsOut`), so it never piles up entries.
- **Adjusting the view replaces.** Search text, the chart type and grouping, income or expenses,
  the span of days, the comparison, the display currency, the growth split: Back leaves the screen in one step.
- **The month and the filters push.** Back undoes "show me this account" or "go to
  October". Everything ticked in one opening of a filter's menu is one entry, so Back undoes it
  together; taking off a filter with × is an entry of its own. Month steps less than 1.5 seconds apart (holding `←`, clicking through the year)
  make one entry, so paging through months never fills the history; a month picked after a
  pause is its own entry. Returning to the entry before (the month or the filter you came from)
  steps back instead of adding a copy.
- **Sessions replace.** Connecting or starting the demo replaces the form with the screen asked
  for, so Back does not return to it; a `redirect` only names a path in this app. Signing out or
  leaving the demo replaces the screen with the form, and Back to an app screen is sent to the
  form again by the session gate, so a signed-out app shows nothing.
- **Everything that goes somewhere is a link** (`Link`, a real `href`): ⌘-, Ctrl- or
  middle-click opens it in a new tab with the same state, and the context menu offers to copy it.
  Actions (Clear day, a filter's ×, the month stepper, the palette's commands, chart marks)
  stay buttons.
- **Scroll is kept per entry.** Back and Forward return the page, the transaction list (to the
  same row) and the accounts panel to where that entry left them; a screen reached anew starts at
  the top; a change of the screen's own search params leaves the page where it is.
- **Every URL restores on reload and in a new tab.** Unknown or invalid params fall back to the
  default, a month outside 1900–2199 lands on the nearest end, an open transaction that no longer
  exists closes quietly, and an unknown path shows "Page not found" in the shell with a link to
  the Overview.
- **Titles name the place and its state**, most specific first, in the reader's language:
  "Edit transaction · Transactions · December 2026 · AqMoney", so tabs and the history list
  read well.
- **Nothing takes a gesture it cannot use.** The document keeps the browser's overscroll (the
  sideways swipe is Back and Forward, a pull from the top reloads on a phone); a sideways
  scroller neither contains overscroll nor turns a vertical wheel into a sideways scroll, so a
  swipe that starts where it cannot move goes to the browser; charts let vertical pans scroll
  the page.

## Color

| Token                | Role                                                 |
| -------------------- | ---------------------------------------------------- |
| `background`         | The window: the sidebar and the space around panels. |
| `surface`            | The panel a screen sits on, and a pane beside it.    |
| `surface-raised`     | The open page in the sidebar, chips, switch tracks.  |
| `surface-high`       | Popovers, menus, dialogs, the chosen tab.            |
| `selected`           | The chosen row or toggle.                            |
| `segment`            | The chosen segment, cut out of its track.            |
| `wash`               | Hover and the highlighted menu row (translucent).    |
| `outline`            | A chart's grid, a budget table's rows, menus.        |
| `outline-strong`     | Field and outline-button borders: one quiet step up. |
| `on-surface`         | Text, expense amounts, primary buttons.              |
| `on-surface-variant` | Secondary text and labels.                           |
| `on-surface-faint`   | Disabled text, placeholders, chart axes.             |
| `income`             | Income amounts and positive deltas.                  |
| `negative`           | Negative balances, overspend, destructive actions.   |
| `caution`            | The middle of a scale, between income and negative.  |
| `savings`            | A savings account's line; its icon in a list.        |
| `transfer`           | A move between own accounts: its icon and its line.  |
| `brand`              | Logo gold: focus ring, text selection, checked.      |

Rules:

- The primary button is ink on black: `primary` fill, `on-primary` text. The logo gold is the one
  accent and never fills a button: it marks focus, text selection and a checked switch or box.
- In a list of transactions only income has a colour, with its plus. A transfer's amount is plain ink, as an expense's is:
  its blue disc says what it is.
- A money color is used for text, a 2px line, an icon's disc, or a fill at 12 to 16% opacity. Never as a solid
  panel background.
- Category colors come from the user's ZenMoney categories. Show them as a solid disc with a filled
  icon on it in the surface colour, 40px in rows and 28px in a ranked list (`IconChip`). Do not color the row. A
  ZenMoney colour is RGB in the low 24 bits of an integer; the top byte is ignored, so a category
  colour is always opaque. A category without a colour takes its parent's, else one of eight
  palette colours (`--category-1` to `--category-8`, set for each theme) picked by the top-level
  category's id, so it keeps its colour everywhere. A ZenMoney colour keeps its hue and has its lightness held to where the icon on it and the disc on the page both read: at least 0.7 in dark,
  at most 0.65 in light (`--category-l-min`, `--category-l-max`, OKLCH).
- The icon is ours for the category's ZenMoney id (`category-icon.ts`), a filled glyph of the same set as every other icon, so
  a category looks alike here and in ZenMoney's apps without copying its drawing. A category without an icon takes its
  parent's, and else shows its initial. Transfers, savings moves and debts show their own icon on a disc of
  their money color. A planned one is a muted icon on `surface-raised`.
- Charts with several series use `on-surface` at stepped opacity (80, 55, 35, 20%) before reaching
  for more hues. The series that the screen is about takes its money color.
- Fields (input, select, combobox, date picker, textarea) are a 1px `outline-strong` border on
  the surface with no fill, so no field is a border and a fill at once. A field in a column of
  figures (`figure`: a budget's limit, a plan in the year's table) is a fill with no border. Hover adds the wash; focus
  turns the border gold with a soft gold ring. The `filled` variant, for the editor's stack of rows
  without labels over them, is the `surface-raised` fill with no border; hover steps the fill up,
  and focus draws the gold border and ring.

### Tokens in code

`apps/web/src/styles.css` holds every token above under its own name (`--surface`,
`--on-surface-faint`, ...) for dark and light, and points the shadcn variables at them. Components
use classes, never raw colours:

| Role                                      | Class                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| `background`, `surface`, `surface-raised` | `bg-background`, `bg-card` or `bg-surface`, `bg-muted` or `bg-surface-raised`     |
| `surface-high`, `selected`, `wash`        | `bg-popover`, `bg-selected`, `bg-accent`                                          |
| `outline`, `outline-strong`               | `border-border`, `border-input`                                                   |
| `brand`                                   | `bg-brand`, `ring-ring`                                                           |
| `on-surface`, `-variant`, `-faint`        | `text-foreground`, `text-muted-foreground`, `text-faint`                          |
| `primary`, `on-primary`                   | `bg-primary`, `text-primary-foreground`                                           |
| Money colours                             | `text-income`, `bg-income/12`, and the same for `negative`, `savings`, `transfer` |
| Category colours without a ZenMoney one   | `var(--category-1)` to `var(--category-8)`, through `categoryColor`               |
| Behind dialogs and sheets                 | `bg-scrim`                                                                        |

## Shape and size

The kit is shadcn/ui's maia style with the preset's small radius (`bbWTBFw`): soft, round
controls, generous spacing. Its stock pill controls were too round for a ledger, so the radii are
small: 8px controls, 10px floating layers, and 14px only on the panel. The roomy feel
comes from size and spacing, not from roundness.

| Class           | Value | Use                                                          |
| --------------- | ----- | ------------------------------------------------------------ |
| `rounded-md`    | 6px   | Key caps, the checkbox, a segment inside its track.          |
| `rounded-lg`    | 8px   | Sidebar links, a title's hover fill.                         |
| `rounded-xl`    | 8px   | Rows, menu and select items.                                 |
| `rounded-2xl`   | 10px  | Popovers, menus, toasts.                                     |
| `rounded-4xl`   | 8px   | Buttons, fields, chips, badges, tabs, dialogs, rail buttons. |
| `rounded-panel` | 14px  | The screen's panel and a pane.                               |
| `rounded-full`  | 999px | The switch, bars, the category pills in the editor.          |

Fixed sizes: `h-row` 60px (40px icon, `size-chip`), `h-row-compact` 40px (28px icon,
`size-chip-sm`), controls `h-control` 40px and `h-control-sm` 36px small (36 and 32px on a phone,
the same token one step down), rail buttons 48px, `w-rail` 70px,
`w-sidebar` 272px, `w-panel` 340px for the accounts sheet, `w-pane` 420px, `w-sheet` 520px. Panels have no shadow; only floating layers (menus, popovers,
toasts, dialogs) take `shadow-2xl`, and in dark they also step up to `surface-high`.

One control height. Every control in a page header or a toolbar is exactly one `h-control` tall:
buttons (New), the search field, segmented controls, selects, a menu's trigger and the period
control. The filter bar's pills are a step shorter, 32px. The border is drawn inside that height (a filled button's fill covers its
transparent border too), and nothing inside a control, an icon, a key cap or a chevron, makes it
taller. They share the 8px radius and 16px side padding (12px beside a leading or trailing icon
and inside a segmented control's segments), and centre their label and icons on one line.
`h-control-sm` is for controls inside a card or a row (Sync now, Edit, a footer's language menu),
never next to a header control. The page header's title row is 64px from `sm` and one control tall
on a phone, whatever it holds, so the title and the controls on its row sit at the same y on every
screen; a row that wraps under it is one control tall, 8px below.

Focus is one ring: a 2px `brand` outline, 2px out, on every action (buttons, links, tabs, rows,
the sidebar, segments, chips, chart hosts), set once in `styles.css` for keyboard focus only; fields
show a gold border and a soft gold ring instead, also when clicked into. Browsers call a clicked
control's focus visible at the next key press, Shift or ⌘ alone included, so the app tracks how
focus last moved (`lib/focus-modality.ts`): after a pointer press no control shows a ring until a
key that moves or acts on focus (Tab, the arrows, Enter) is pressed. The browser's own ring on a
focused chart is never drawn. A row never takes focus from a pointer press; pointer hover and
selection are the wash and the `selected` fill.

Contrast: in light, `income`, `negative`, `savings` and `transfer` measure 3.4 to 4.5 on `surface`
(large-text level), and `on-surface-faint` fails in both themes by design, since it is reserved for
disabled text, placeholders and chart axes, never for figures. The gold focus ring is 1.8:1 on white
and 10:1 on dark. The category palette's discs measure 3 or more on the panel in both themes, and so do the icons on them. `outline-strong` as a field border is a quiet step above `outline`: about 1.6:1 on white and
1.6 to 1.8 on the dark surfaces. That is below 3:1 on purpose; a brighter border read as out of
place on the black ledger, and the field's label, placeholder and focus outline carry it.

## Typography

Inter for everything, from Fontsource; it draws the tenge sign and Cyrillic with the Kazakh
letters, so amounts set in one face. The system monospace face is only for identifiers. Cyrillic
and the tenge sign must render; verify both when changing fonts.

| Style      | Size / line, weight                   | Use                                          |
| ---------- | ------------------------------------- | -------------------------------------------- |
| `poster`   | 34 to 76 / 1.02, 600, −4%             | Year Wrapped only: a card's one sentence.    |
| `display`  | 40 / 44, 500, −3%                     | The one headline number of a screen.         |
| `page`     | 24 to 32 / 1.25, 500, −3.5%           | The screen's title, often its month.         |
| `headline` | 26 / 32, 500, −3.5% (20px on a phone) | The figures a screen opens with.             |
| `title`    | 16 / 24, 500, −1.5%                   | Section and dialog titles.                   |
| `body`     | 15 / 22, 400                          | Rows, forms, controls, most text.            |
| `label`    | 13 / 18, 500                          | Second lines, column and group heads, chips. |

In code these are the `type-*` utilities. A `font-*` class next to one of them wins. The
primitives' own `text-sm` and `text-xs` are moved to body and label in `styles.css`, so a shadcn
component sets its text on the same scale. Sentence case everywhere. No uppercase labels. A label
that heads a group of rows or figures (the accounts panel's groups, "Grew" and "Fell", a stat's
name) is muted and stays quiet; only a card's own name is a `title`.

### Amounts

- Always `tabular-nums`, right-aligned in columns.
- By default ("Automatic" in Settings), a space is the thousands separator, comma or point by
  locale: `26 320,50 ₸`, `31 240.50 ₸`, and the currency follows the number after a no-break space
  in every language, also in English.
- The reader may pick a fixed currency format in Settings, kept on the device:
  `₸ 123'456.78`, `123.456,78 ₸`, `₸1,23,456.78`, `₸123,456.78` or `123 456,78 ₸`. It applies to
  every amount through `formatMoneyParts`; a code such as USDT keeps a space from the digits, and
  the sign leads: `−₸123,456.78`. The other rules below hold in every format.
- Minor units appear only when they are not zero, in the same ink as the integer part:
  `623 362.47 ₸`, `61.40 USDT`. A whole amount has none: `37 300 ₸`, `0 ₸`, never `5 000.00 ₸`.
- ZenMoney's BTC counts micro-bitcoin, as its own apps show: `100 000 µBTC`, never `BTC`.
- Use `KGS` for the Kyrgyz som because its symbol is missing in some fonts.
- Income has a leading `+` and the `income` color. Expenses have no sign and plain ink. A negative
  balance has a leading `−` (U+2212) and the `negative` color.
- A converted amount is shown as an exact figure, with no `≈`. Its tooltip gives the native amount,
  the rate, and the rate date.
- Cross-currency transfers show both sides: `27 750 ₸ → 61,40 USDT`.

## Components

One kit: shadcn/ui on Base UI in the maia style, from the preset `bbWTBFw` (maia, neutral, Inter,
small radius, subtle menu accent), with this file's colours in place of the preset's
amber theme and Ionicons in place of its Phosphor icons. Every control is a shadcn primitive: button, toggle, toggle group, badge, kbd, input,
input group, textarea, field, label, select, combobox, checkbox, switch, calendar, tabs, card,
collapsible, scroll area, separator, table, alert, empty, skeleton, spinner, toast, dialog, alert
dialog, sheet, popover, tooltip, dropdown menu, context menu and command. An input's `cell` variant
is a field that reads as a figure in a table: no outline at rest, right-aligned tabular numerals. Primitives live in
`apps/web/src/components/ui`; the product components below live in `apps/web/src/components` as
compound slots. `/ui-kit` renders all of them; it is a technical page, public by URL and
not linked from the app. shadcn's sidebar is not used: the sidebar is narrower and simpler than what
it provides.

Icons are Ionicons, filled everywhere, 18px in controls, 20px in the sidebar and 24px in the tablet rail; the few it has
no filled drawing of are in `components/icons.tsx`. Arrows, chevrons, × and + stay strokes, as they have nothing to fill. Key caps are shadcn `Kbd` at its stock small size
(20px, 12px text, small corners), one per key, through `ShortcutKeys` and `useShortcutCaps`,
which ask TanStack Hotkeys how the platform writes a key: ⌥ ⌘ ⇧ ↵ on a Mac, Alt, Ctrl, Shift and
Enter elsewhere. A cap is a tint of the ink it sits on, never a fill of its own: 8% ink with 80%
ink text on the page, cards and menus (6.4:1 or more), the button's own colour at 12% inside a
button, and in the tooltip 15% of the page colour over the tooltip's ink (11:1 or more). The
tooltip itself is inverted ink, the label in the page colour (16.8:1 dark, 17.1:1 light).

- **Section.** `Card`: a title, an optional action at the end of its row, and the content 16px under
  it. No surface, border or padding of its own; the panel is the only box.
- **Row.** 60px: a 40px disc, the title over a muted second line, the amount on the right. A transaction's second line is
  the account, then the payee and the comment, the same at every width.
  A receipt is a small icon after the title.
  `density="compact"` is 40px with a 28px disc and one line, for ranked lists. Hover, and a row
  that a linked chart points at (`highlighted`), is the wash; selection is the `selected` fill.
  Used for transactions, accounts, movements and ranked lists.
- **Bar.** A limit's bar is 6px, the month's 8px, round at its ends, on a `surface-raised` track.
- **Stat.** Label in muted body, value in `headline`, optional delta. Stats that describe one
  thing (a deposit, a period) share one surface, separated by spacing; a screen's own headline
  figures (the Overview's month) stand in a row 48px apart, and each one whole opens what the figure is made
  of (`StatAction`): a screen, with a caret right, or the sum in a popover, with a caret down, the caret shown on hover.
- **Delta pill.** `+6,7%` on a 12% tint of its money color.
- **Segmented control.** View switches, theme and language.
  `SegmentedControl`, on the outline ToggleGroup with no spacing: segments 2px inside one
  `surface-raised` track with no border, the chosen one on `segment` with its corners following the
  track's.
- **Switch.** A pill 44 by 24px (36 by 20 small) with a white thumb 2px from every edge; gold when on.
- **Slider.** `Slider`, for a figure that is tried rather than typed: a 6px track filled in ink up to a
  16px thumb. The value stands above it, and what it changes follows as it moves.
- **Switches above the content.** Prefer a separate page to a tab switch: a different subject is a
  page of its own in the sidebar (Budget, Schedule), and views of one subject stand under each other
  on one page (Net worth). Choices that change how one section is drawn rather than which figures it
  shows (a chart type, a grouping) are segmented controls at that section's head, in place of its
  title, every option in sight with its icon, so each is one press. A screen has at most one row of
  switches above its first section on desktop, and one or two compact rows on a phone; the period control
  and the filter row under the header, with Breakdown's side in it, do not count.
- **Corner menus.** The sign-in screen puts language and theme in its top-right corner, each a
  compact quiet select (`variant="quiet"`, no border, muted ink until
  hovered or open) showing its icon and the current choice. Settings keeps the segmented controls.
- **Transaction search.** Free text: every word must appear in the payee, comment, category (or
  its parent) or an account name, and a number may instead be the start of an amount, so words and
  an amount combine ("taxi 1500"). The text is the `q` param. It holds words only: narrowing by a
  field is the filter bar's. On
  Transactions it is a field always in sight, up to 288px at the header's end before New, narrower before New would wrap, showing its key
  while it is empty; on a phone it is a row of its own under the title, over the filter bar. Each day's heading carries its own totals, muted like the
  day (income keeps its +, not its green), and a list cut to a period opens with what it spent,
  earned and kept, counted as the Overview counts its month.
  `/` focuses it; Esc clears the text, then leaves the field. Deleted rows stay a hidden filter,
  never a pill. Right-clicking a transaction
  row in any list (Transactions, Overview, Breakdown's largest, a sheet on Net worth) opens its menu:
  Duplicate, then Transactions narrowed to its payee, its category and each of its accounts, each
  of which replaces the filters and the search and keeps the period, then Delete, which ends in a
  toast with Undo and asks nothing first.
- **Filter bar.** The one way to narrow a screen, the same on Transactions, Overview, Breakdown, Budget and
  Schedule: a row of 32px pills under the header, one per field, always there and always in the same
  order, so what can be filtered is seen without opening anything. Transactions offers Account, Category,
  Payee, Type and More; a report offers Account and Category. While the ledger loads the pills stand
  in place, not yet pressable. On a phone the row waits behind the header's filter button (The phone page).
  Off, a pill is outlined in muted ink with a caret. On, it is filled with `selected`, with no
  border, and says the values in place of the field's name, after the mark of the first: a
  bank's logo, a category's icon in its colour, a payee's logo, else the field's icon. It names up to
  two values, or the first and a count ("Food +2"), with the whole list in its tooltip; what is left out
  reads "Except Rent". Its × takes the field off and keeps the focus on the pill. Clear all follows
  once two filters are on.
  Pressing a pill opens its own values under it, never a dialog; `F` opens the first. On a phone the menu is a sheet
  from the bottom, its search unfocused so the keyboard stays down, and the row scrolls sideways
  instead of wrapping. More holds the switches: "Accounts in balance", "Uncategorised", "Refunds" and "Has a receipt".
  One that is on gets a pill of its own after More, so the open menu does not move. A
  screen with a single switch (Breakdown's "Optional only", Schedule's "Uncategorised") has it as a pill without a
  caret, turned on by a press.
  A menu starts with a search, except Type's four values. Value rows start with a checkbox. Ticking a row applies at once and the menu stays open, so several are picked in
  one visit and there is no Done and no Apply. Account and Category switch between Only these and All except, to leave out the ticked values. An account row shows its logo or glyph
  and a category row its icon in the category's colour. Subcategories sit under their category, their
  checkboxes in the same column and their icons under its name; ticking a category ticks its
  subcategories, and a category with only some of them ticked shows a dash, as does an account in
  several currencies with only some picked. Its pill then names the currency. Show archived, at the menu's foot, reveals
  archived values, marked Archived; a value already applied stays listed and can be unticked. Payees
  list the first 50 until text narrows them. Esc closes the menu and returns to the pill.
  Each filter is its own search param (`types`, `accounts`, `categories`, `excludeAccounts`,
  `excludeCategories`, `payees`, `uncategorised`, `refunds`, `receipts`, `inBalance`; accounts and
  categories by id, so a rename keeps a link), and the bar keeps no state: it, the accounts
  panel and a link always agree, and nothing the URL does not show changes a figure.
  Values of one filter are alternatives; different filters and the search must all hold. A category
  takes its subcategories, and an account matches either side of a transfer. An exclusion wins over
  an inclusion, so "Food except Groceries" works, and adding one drops an inclusion it would empty.
  An id the ledger does not have shows a removable "Unavailable" pill and an empty screen, never
  every account. The accounts go along between screens; the other filters belong to the screen they
  were set on, and a link from a filtered report into Transactions carries them. What is about the
  whole balance (the safe-to-spend estimate, net worth, loans) is left out of a
  filtered screen. Accounts and categories once left out on the device by the old Scope dialog are
  offered as filters once, and forgotten either way.
- **Deleted transactions.** ZenMoney keeps a deleted transaction, so it can come back. They are a
  hidden filter, with no button, switch or pill: `deleted=true` on Transactions adds deleted rows to
  the list, with any search, filters and period, so a list with them stays a link. No other list
  shows them. A deleted row is listed in its day, faded, its second line starting "Deleted"
  and its amounts struck through; no total counts it, a day's heading or any report.
  Opening one shows that it is deleted and Restore, in place of the editor; its right-click
  menu starts with Restore, and a selection holding deleted rows offers Restore alone. Deletion
  is final in ZenMoney, so Restore records it again as a new row, and the deleted one stays in the list. Deleting from the editor ends in a toast with Undo.
- **History only.** The list is what was recorded: no figures over it and no planned rows. What a
  filtered list adds up to is Breakdown's, and planned operations are in Schedule. A
  link from when they were here (`planned`, `plan`, `record`) opens them there. A transaction that
  repeats is still made here: a new expense, income or transfer has Repeats as its last row (Doesn't
  repeat, every day, week, month or year), and saving one starts a plan on its date. The
  transaction is recorded as the plan's first operation when its day has come; one dated ahead is
  only planned. The toast says where the next ones are.
- **A date ahead is a plan.** Saving an expense, income or transfer dated after today, new or
  edited, writes a planned operation and no transaction (an edited row is deleted), and the toast
  says so. It has no Split. A debt stays a transaction.
- **Advanced transactions view.** Settings → Layout → Transactions screen,
  Standard or Advanced, remembered on the device; from 1280px only, the standard list below. The
  new-transaction form is the right pane, where the editor opens in the standard view, and it never closes: a save starts the next
  one on the same kind, accounts and date with its amount focused, and `N` focuses it. Opening a
  row edits it in that pane, and closing brings the form back. The list is a table on the full
  width, a 40px row per transaction with a 28px disc and no rules, under the same day headings: Category,
  Account, Payee, Comment and Amount, each column dragged by its heading to move it and by its
  edge to resize it (or, focused, with the arrow keys). Columns, an icon at the header's end,
  turns columns on and off, moves them and resets them. The columns give way to their minimum
  widths before the table scrolls sideways, so the amounts stay in view.
- **Period control.** The time a screen covers is one control (`PeriodStepper`). It is
  the screen's title: "December 2026" at title size, then the step
  back and the step on; the screen's own name stays for a screen reader, and the sidebar shows it. On a phone the name is the title and the period stands beside it, its month short. The name
  keeps the width of the longest month or preset, so what follows it stays put. All
  time has nowhere to step: its steps are disabled, and left out on a phone. Transactions, which opens
  on all time, has no step buttons: a caret after the name shows that it opens the picker.
  `←` and `→` make the same steps on every screen, and the name opens the period's picker. It
  names a month (Overview, Breakdown, Budget), a quarter (Breakdown), a year (Breakdown, Budget's year table) or a span of days
  (Net worth, Transactions). Schedule's calendar follows the title; what else narrows the page is in the row
  under the header: the filters, Breakdown's Expenses or Income, Net worth's currency. Only New sits
  at the header's end, after Transactions' search, and what changes one card (a chart
  type) sits in that card.

  The period follows the reader between screens, by the sidebar, a screen's shortcut and the command
  menu alike: the month between Overview, Breakdown and Budget, with what it is compared with. Transactions and Net worth keep their own: all time unless narrowed, and the past 12 months.

- **Month picker.** The month in the period control: previous and next month on its
  ends, the month's name between them. The name opens a picker: a year stepper over a grid of the
  twelve months, the current month ringed, the chosen one filled, "This month" at the foot; every
  month from the first one with a transaction can be picked, with data or without, and arrows
  move through the grid. Before that first month there is nothing to show, so the step back, the
  months before it and `←` are disabled there. It writes the same `month` search param as the
  arrows and `←` `→`. On Budget the picker opens with a Month | Year switch: Year shows the year's
  table, and the control then names the year, steps by years and opens a grid of years, from the
  first one with a transaction to the one after this one. On Breakdown the picker opens with a
  Month | Quarter | Year switch (`unit` in the URL, months left out): Quarter steps by quarters and
  picks from the year's four, Year is the year's stepper. `month` stays the anchor, so a quarter or
  a year is the one that month is in, and going back to months lands on it. `unit` is Breakdown's
  own and is not carried to other screens.
- **Compare with.** What a month is compared with on Overview and Breakdown: nothing until the reader
  asks. The period picker lists the choices under its grid, after a divider,
  the previous month, the same month a year earlier, or a typical month, the average of the three
  months before, counting only months from the ledger's first. Each row names the base and the days or
  months it reads ("Previous month · 1–5 Nov", "Typical month · Sept – Nov"); a base the ledger does
  not reach back to is disabled and says so. Picking one applies it immediately and highlights the row.
  Picking it again clears the comparison. It is in the URL as
  `compare` (`previous`, `year` or `typical`; absent is off) and kept when moving between the two.
  Every comparison on the page follows it: the stats' changes, the spending chart's dashed line,
  Breakdown's total and What changed, whose captions name the exact months or days ("−12% vs
  November", "vs 1–5 Nov"). Without a base the page shows none of them, and What changed is not there.
  While a month runs, each base month is cut to as
  many days as have gone by, so its first days are not set against a whole month; the chart's
  dashed line still runs the base's whole month. On Breakdown's quarters and years the bases
  are the same, a period at a time: the previous quarter or year, the same quarter a year earlier
  (not offered for a year, where it is the previous one), or a typical quarter or year, the average
  of the three before. A running quarter or year cuts its bases to as many days.
- **Period picker.** The span Net worth and Transactions cover, in the period control,
  naming it ("Past 12 months", "1 Jan – 30 Jun 2026"); the name keeps a width, so switching
  presets moves nothing. The ends step to the span of the same length before and after: a span
  that opens with a month moves by its months (the year to date steps back to all of last year),
  a span between the same day of two months by those months, any other by its days. A step that
  lands on a preset is that preset again, the step on stops at today, the step back at the first
  date with data, and all time has no steps. The name opens the screen's presets in a list
  beside a range calendar (two months from `lg`, one below; a sheet from the bottom on a phone,
  the presets in two columns over the month): a preset applies at once; on the calendar the first press
  picks the first day and the second the last, which applies. The calendar offers the first date
  with data to today, Monday first. The chosen preset is pressed, a picked range shows as Custom.
  The URL says `period=1y` or `from=2026-01-01&to=2026-06-30`, both days included. Net worth offers these presets (past month, 3 months, year to date, past 12 months, last year,
  past 3 years, all time). Transactions
  also offers Today, Yesterday, This month (to today) and Last month, its months by the user's month
  start day, and opens on all time, so a search, an account or a person's debts shows its whole history; a link
  from a screen that goes by month ("All transactions" on the Overview) opens that month as its
  days. A list a narrower period leaves empty offers "Show all time" in its empty state.
- **Rows without a date.** A transaction dated 1 January 1970 has no date: it is how an opening
  amount of a deposit or a loan is kept. It is part of every balance and of no day, so "All time"
  opens on the first dated transaction, no chart starts in 1970, and the list heads such rows
  "Opening balances". It is what the account started with, so it is never income, an expense or
  money saved: no total counts it, in a day's heading or any report. The
  editor's date field reads "No date" for it, and the CSV export leaves its date blank.
- **Editor.** Compact, one column. Its head is the title ("New transaction", "Edit
  transaction"). The form's first field is the kind, a full-width segmented control, so changing
  it is one press: Expense, Income, Transfer, Debt. Debt is ZenMoney's two
  debts; Lent and Borrowed are two pills where the other kinds have their categories, and as tall,
  so changing the kind, or typing the first digit, never moves the amount or the rows. At the header's end a
  More menu when editing (Duplicate; then the row menu's filters, the list narrowed to this payee,
  category or each account; then Delete), and the close ×. Lent and Borrowed are ZenMoney's debts,
  a transfer to or from the debt account naming the person as the payee, so they show in the
  accounts panel's Owe me and I owe; they are offered only when there is a debt account, and the
  person is required.
  - Expense, income and debts lead with the amount: large, centred, in plain ink with no sign,
    since the kind over it says which way the money goes. It accepts math (`1200+350*2`) and shows `= 1 900 ₸` under it while
    the text is a sum. Its currency is the account's, and the code stands beside it only when that is not the main one. The account is the first
    row under the amount, since it decides that. Changing it to an account in another currency keeps
    the number as typed; nothing is asked.
  - An account in several currencies is one entry in the list and starts in its main one. Pills
    under it (the `chip` toggle, `xs`) pick another. Both sides of a transfer can be the same
    account in two currencies: the one the other side is on is off, and the row reads "Currency
    exchange" with the account's name. The plan editor does the same.
  - On a touch screen amounts are typed on the form's own keypad (`Keypad`), edge to edge at the
    form's end. The system's would cover the fields, and has no arithmetic. A row of + − × ÷, "="
    and a key that hides it sits on `selected` over the digits on the raised fill, with lines
    between. A key acts as it is touched, thousands are grouped as they are typed, and holding
    Delete clears the amount. The keypad is there while an amount is being typed, through a press
    on any other control; typing in a text field, or opening All, gives its room to the rows. The
    focus is the caret alone there, with no ring round the large amount, and the line the result
    stands on is kept, so nothing below moves, with as much room over the amount.
  - There is no currency to choose on an account that holds one. A purchase recorded in a currency of its own, as by a
    bank or another of ZenMoney's apps, keeps it: its code beside the amount opens the list of currencies, the account's
    first, and a "Charged" row under the account (suggested from the rate) has what the account paid. There is no Details
    or other fold: what is rare is small, or last.
  - A new transaction or plan starts on the account the screen is filtered to, else on the default
    account set in Settings or on the account itself, else (Auto) on the one most expenses of
    the last two months were paid from.
  - Then "Category" heads up to three pills (the `chip` toggle, fully round), each a category's icon and its name, and All. An icon is grey until its category is chosen, then in its colour.
    Split is at the heading's end and nowhere else, off until there is an amount to share out.
    The pills are the likeliest for this entry, and the chosen ones are always among them
    (ZenMoney keeps several; the first is the category). Every
    expense or income of the last year votes for its category, less the older it is, more the
    closer its amount is to the one typed, and far more when it went to the payee chosen, or to
    one that reads like what is being typed ("mag" or "Magnum" for "Magnum Cash&Carry", a little
    less than the same name). With no payee to go by, a routine leads whatever the votes: the same
    amount to the last unit, in the same currency on the same account, filed the same way at least
    twice and more often than not (a 110 ₸ ride). The order follows the amount and the payee key by
    key, and holds while the pointer or the focus is on the pills; nothing is picked for the
    reader. The other way round, with a category chosen the payee
    list opens with the places used in it, the most used and the most recent first, then the rest. A
    pill is a toggle on the `selected` fill when chosen. All unfolds the whole list in place under
    the pills, outlined, to find another or pick several: a search field, then two columns, the
    categories by name on the left (a caret marks one with subcategories) and, on the right, the
    subcategories of the one under the pointer or the arrow keys, by name. A press on a row
    picks it or drops it, with a check at its end; a category with subcategories shows them on
    the first tap where nothing hovers, and is picked on the next. While a search is typed the
    columns give way to one list of what matches, a subcategory by its full "Food › Groceries"
    name. All, on the `selected` fill while open, or Esc folds it.
  - On a phone the form is a screen of its own, laid out as ZenMoney's app has it, since that is the
    habit its readers bring: Back and Save at the top, the kind as a rounded track (`pill`), then
    the amount, which stays while the rest scrolls, with Split at the start of its line. The
    categories come next with no heading: one line of up to eight pills that scrolls sideways, with
    All held at its end, so nothing under it moves and the rows down to the comment fit over the
    keypad. Then full-width rows with a line between
    and no fill (the `row` variant of button, select, input group and the date picker): the
    account with its balance, the date (Today or Yesterday in words, the other one at the row's
    end), the payee with up to three likely payees under it once a category or amount is entered,
    the comment, then the rest. A transfer leads
    with its amount too, with a button that swaps its accounts at the start of the line.
  - Then a stack of filled rows (the `filled` variant of select, input group and the date
    picker: the raised fill, no border, no label over it, the label kept for screen readers), each
    with a leading mark, as the account is (its logo and name, the balance after the edit muted at the
    end, dots when its group is hidden): the date (the time the row was made muted at the end; inside the field's end a small
    quiet Yesterday button (muted ink, no border) that sets it in one press and is gone once yesterday is the date),
    the payee or the person (on an expense or income a QR button at the field's end scans a receipt,
    gone once there is one; once a category or amount is entered and the field is blank, up to three
    likely payees from history appear under it for one-tap selection, ranked by category, amount
    similarity, account, recency and frequency, with routines leading and weak matches omitted),
    the comment, the receipt itself, then Repeats on a new one, always last.
  - The payee list marks each payee as an account is marked, in a 32px slot: its logo at 24px
    (its website's icon, for the website its name or the bank's wording names), else a shop glyph,
    or a person for someone only ever named on debts, bare in muted ink. The chosen payee's logo
    leads the field. Typing finds a payee by its name first, then by the payee text or bank
    wording of its transactions ("cash carry" finds Magnum). A name that is no payee's is offered
    last as "Add …", and saving it creates the payee record with the transaction, as ZenMoney's
    apps do; a text a bank import left without a record stays as it is until changed. With
    nothing typed, people owed come first for a debt and everyone else first otherwise.
  - A transfer is the from account with its amount row under it, a small round button between the
    pairs that swaps them, then the to account and its amount row (between currencies its own
    amount, else the same one), then date and comment.
  - Under the fields, muted and centred: Created and Updated when editing, and for a transfer
    between currencies the rate its two amounts imply ("1 USDT = 451.95 ₸").
  - A transaction's own account and categories are always offered and named, even archived; an
    account that is gone reads "Deleted account", never an id. No hints under fields. Save is one
    full-width button at the end: `⌘↵`, close `Esc`, Delete asks first, Duplicate is a link to a
    copy dated today.
- **Receipt and split.** A transaction with a receipt QR (scanned by ZenMoney's app) shows the
  receipt's date, time and items. A Kazakh receipt opens its fiscal operator's page in a frame, items and
  all, or in a new tab when the operator refuses frames; a Russian one has no page, so only its total is known. Split shares an expense or income out
  into parts with their own amount, category and comment: what the parts leave stays on the
  original, shown live (or, when two or more parts account for the whole total, the first part
  stays on the original). Items can be ticked directly in the receipt card or in the split dialog,
  assigned to a category in one step, and unticked individually; when the items cannot be read, the
  receipt's page sits beside the parts instead. Every part keeps the receipt's QR code; when two or
  more live transactions share one receipt, the list notes the count on each row and highlights its
  siblings while one is open, and the receipt card lists all linked transactions with their combined
  total and links between them.
  Scanning fills in the amount and the date, and the payee when an earlier receipt came from the
  same cash register, under the name it was saved with. A payee already chosen stays. For a shop not
  scanned before, the suggestion under the payee is the seller the receipt names, never a guess
  from history.
- **Merge.** The opposite of split: ticked transactions become one. A row's
  icon is its checkbox: with the pointer on the icon, or keyboard focus, a hollow disc takes the
  glyph's place, and a ticked row's icon is a gold disc with a check. Hovering the rest of the row
  only washes it, so icons never swap under a passing pointer (`X` ticks the current row, `Esc`
  clears). Shift with a click on a row or its icon, or `⇧X`, ticks every row from
  the one last clicked, as a file list does; ⌘ or Ctrl and a click still open a new tab. A ticked
  row takes the brand's tint (`brand` at 15%), apart from the open row's `selected`. While rows are ticked, the header turns
  into the selection's: clear ×, the count, Delete (a trash button; it deletes every ticked row
  at once, with one Undo for all of them), Change, and Merge from two rows (Restore alone when a
  ticked row is deleted). The dialog shows the rows, an
  arrow, and the one row they become as the list will show it, titled by its kind ("Merge into an
  expense"). Expenses and income on one account net out (a 3 000 ₸ purchase and 120 ₸ change make
  a 2 880 ₸ expense) on the largest row of the side that wins, which keeps its category, payee and
  date and takes what it lacks from the others; the others are deleted. Transfers, debts, two
  accounts or amounts that cancel out say why in place of the result.
- **Settings sections.** A list down the left, 208px, in three groups: App (Appearance, Layout,
  Keyboard), Money (Currency and month, Categories, Payees, Banks) and Data (Sync, Export and
  backup, Account). The open section is beside it and in the URL (`section`). Categories, Payees and
  Banks are screens of their own, so they carry a caret. Where the two do not fit (a phone, or a
  small window with the accounts panel open) the list is the first screen, each group a card, and a
  section opens over it with a back link before its title. The home page sits in Appearance with
  the choices it syncs with. Layout groups navigation and accounts, report and transaction
  options, then page blocks in menu order. The same blocks appear in the right-click menus.
- **Exchange rates.** Currency and month lists the available rates for USD, EUR, RUB, CNY, GBP,
  KZT, KGS, UZS and TRY alongside all currencies used in accounts or transactions. Each appears
  once against the main currency, with its rate date. The main currency has no row of its own.
- **Command palette.** shadcn `Command` in a dialog. `⌘K` for navigation, actions (new transaction, sync, hide a group's balances, the
  panel, leaving the demo), theme and language. The dialog ships with the app and opens at once; its commands
  load on their own once the browser is idle or the pointer or focus reaches the sidebar's button, and
  a spinner holds their place if they have not arrived.
- **Shortcuts.** Shown as key caps beside their action, except in the phone layout and on a
  touch-first device. `⌘K`
  menu; `⌥1` Overview, `⌥2` Transactions, `⌥3` Schedule, `⌥4` Budget, `⌥5` Breakdown, `⌥6` Net worth, `⌥7` Projections once it is on (Alt and the digit on Windows and Linux), in the sidebar's order and named in each item of it, the menu and
  Settings; `N` new transaction, `/` search, `F` the first filter, `J` `K` move through a list and `Enter` opens, `X` ticks a row and `⇧X` a range, `←`
  `→` previous and next month (unless a focused control such as a chart moves with them), `T` switches between expenses and income on Breakdown, `⇧A` `⇧H` `⇧D` `⇧L` `⇧R` hide cards and accounts, savings, debts,
  loans or reserves, `⌘B` the sidebar, `⌥0` Settings, `⇧S` sync now, `⇧N` scan a receipt, `⌘↵` save, `Esc` close.
  Single-key shortcuts can be turned off in Settings; the screens' shortcuts stay on.
  - Categories, Payees and switching the theme can be given keys, and have none by default.
  - The keys above are the defaults. Settings → Keyboard reassigns or removes any but `Esc`: press
    a row's key caps, then the new keys (`Esc` cancels, `Backspace` removes). Keys another action
    holds, and the ones that press buttons or walk lists (Enter, Space, Tab, `↑` `↓`, Home, End),
    are refused with the reason under the row. Every key cap in the app shows the reader's keys.
  - Why Option or Alt and a digit: `⌘`/Ctrl and a digit switch browser tabs in Chrome, Safari,
    Edge and Firefox, and Ctrl and a digit switches Spaces on a Mac when Mission Control's
    "Switch to Desktop" shortcuts are on. Option or Alt and a digit has no browser shortcut in
    Chrome, Safari or Edge on macOS and Windows. Firefox on Linux uses Alt and 1 to 9 for its
    tabs, so there the menu and the sidebar are the way to a screen.
  - The digit is matched by its physical key (`Alt+[Digit1]`): on a Mac, Option and 1 reports the
    character it types (¡), not 1. In a focused text field the chord is left to the field, as
    every Alt chord is, because Option and a digit types characters some layouts need (`#` on a
    British Mac, `[` on a German one); elsewhere the key press is taken and types nothing.
- **Empty, loading, error.** shadcn `Empty`, `Skeleton`, `Alert`. Every data region has all three,
  inside its Card: a skeleton in the shapes of what is coming, at its sizes (`components/skeletons.tsx`: rows, a ring
  with its list, bars) in a tenth of the ink, which shows on both grounds, an Empty with a way forward, an Alert
  with a retry.

## Charts

TanStack Charts. Load its Intent skills before building one.

- Prefer classic chart types that people already know how to read: bars for amounts per period,
  diverging bars for income against expenses, a line for a running total. Reach for an area only
  when the filled region itself means something, as in an exchange rate's gap. Net worth's Flow
  and the dots on Projections are the exceptions: each shows what a classic chart cannot.
- Lines are 2px. Areas fill at 12 to 16% of the line color, flat, no gradient.
- Axes: no axis lines, horizontal grid in `outline`, labels in `on-surface-faint` at 12px.
- Hover: a vertical crosshair in `on-surface-variant`, a dot on each series, and a tooltip on
  `surface-raised` with every figure at label size: the total first, a rule, then what it is made
  of and the rates a converted value used. A result the rows add up to (kept, growth, the exchange gap) closes them instead. The tooltip body is `ChartTooltip` (`components/charts`), which owns its
  surface; the library only places it. Bars hovered as a column get a 5% ink band instead of a
  line. Several rows of one period (balance history) share one crosshair by date.
- Every chart has a text equivalent beside it (the ranked list, the accounts table, the waterfall
  list) or a name that says what it compares, and is reachable by keyboard: arrows move through
  points, Enter selects.
- Every chart with axes has the same fixed frame around its plot (`plotMargin` in
  `components/charts`): a 64px gutter on the left for the y labels, right-aligned in tabular
  numerals, which holds the longest compact label either language writes ("−750 тыс."), a 24px
  band under the plot for the x labels, 8px above and 12px on the right. The x axis always spans
  the whole period. So turning a series off, another period, currency or language, or hidden
  figures never move the plot or its bars sideways. Axis labels are compact, up to four
  significant digits, so a narrow range still has distinct ticks.
- Legends are names with a swatch that toggle series, with nothing behind them, on one line at every
  width: when they do not fit,
  the line scrolls sideways (a trackpad's sideways swipe, Shift with a mouse wheel, a mouse drag,
  Tab), and an end with more
  beyond it fades. So a legend is always 28px tall, and neither its names nor a hidden
  series moves the plot. A name that is on is in ink, its swatch in the series' colour; one that is off is
  muted and struck through and its swatch in faint ink (a block hollow), so off
  reads at a glance. They are toggle buttons (`aria-pressed`), reached with Tab and switched with
  Enter or Space. A chart's own controls (a split, a range) never share a wrapping line
  with the legend: they keep one place at the end of the legend's row, or a row of their own on a
  phone. Plots have a fixed height, and a loading note floats over the plot instead of taking a
  row.
- Sankey for cash flow: income on the left into one total, then what was kept and the categories, then their
  subcategories. Ribbons are flat, with square ends, in the color of their destination at 30%, and highlight
  their whole path on hover.
- Category breakdowns show a donut and a ranked list, never behind a toggle: side by side when
  the block is wide enough for the list's names and figures, the list under the donut when it is
  not. The donut's inner ring is categories. The outer ring is drawn only over a category whose
  month is split across subcategories: one arc per subcategory inside the category's angle, then
  one for what was recorded on the category itself, in stepped tints of the category's colour
  (75% down to 35% into the surface), never the subcategories' own colours. A category whose
  month is on no subcategory splits by payee instead when two or more paid or were paid (salary
  from two employers), the same way, with each payee's logo on its chip, else its initial, and "No payee" last; a
  category with neither has no outer arc. Grouped by payee there is no outer ring.
- The ranked list's rows are the category's icon in its colour, name, change,
  share and amount; the name takes the free width and the figures keep theirs, right-aligned in
  tabular numerals. A category with subcategories has a chevron and expands in place (click,
  Enter or Space, the right and left arrows) to indented subcategory rows, each with its own icon
  in the category's colour; whether it is open is local to the screen. Hovering a category's
  slice lights it, its arcs and its row; hovering an arc lights it, its category and its
  subcategory row; hovering or focusing a row lights its marks. The rest dims. Beside the donut,
  never in its hole (a seven-figure total and a long name do not fit there), a readout shows the
  hovered item's name, amount and share of the month, or the total when nothing is hovered; it is
  at least as wide as a large total, so hovering moves nothing, and on a very narrow screen it
  goes under the ring. Income gets the same block as expenses.
- Breakdown adds three alternative chart types for the same breakdown, each 384px tall, as
  the donut, Cash flow and the eight 48px rows of the list are, so switching between them changes no height: Trend (bars stacked by
  category across months, with an average line), Tiles (treemap, a split category's tile a faint frame of
  its colour holding its subcategories' tiles in the donut's tints) and Bubbles (circles whose area is the amount,
  packed into a wide cluster; a split category is a faint circle of its colour holding its
  subcategories' circles in the same tints). Tiles and Bubbles fill at 42% of the line's colour
  and lift the hovered one; they stay linked to the ranked list as the donut is. A long list
  folds after seven lines into "N more". There the block keeps one size: side by side, the list
  has a column of at most 28rem and every chart the rest, so switching the chart moves nothing and
  each gets the same room (the donut and its readout from its left edge). The list is as long as its lines, and an
  opened category makes it longer.

## Screens

| Screen        | Question it answers                                                 |
| ------------- | ------------------------------------------------------------------- |
| Overview      | How is this month going?                                            |
| Transactions  | What happened, and is it recorded right?                            |
| Net worth     | What am I worth, how much have I saved, and where did it come from? |
| Projections   | Where is my money going, and how long would it last?                |
| Subscriptions | Which subscriptions renew next and what do they cost?               |
| Events        | What did a trip or project cost me?                                 |
| Breakdown     | Where did the money go this period, by category or payee?           |
| Year Wrapped  | What was this year like?                                            |
| Budget        | Am I within this month's limits?                                    |
| Schedule      | What is due, and what did I miss?                                   |
| Account       | What happened on this account?                                      |
| Categories    | Which categories do I sort by, and how do they look?                |
| Payees        | Which payees does ZenMoney know, and which are duplicates?          |

### Overview

This is the screen from 640px up. A phone has Home in its place (Layout).

One figure per question, then the line that led there. Top to bottom: what came in, what went out
and where that leaves the money; the month's spending; how it built up by day; its transactions; what is planned
next. Every category's detail is Breakdown's, and longer history is under Net worth.

**Figures.** Three in a row (`StatCards`). Each opens what it is made of, with a caret on hover saying which way:
Income and Expenses open Breakdown on the same month, filters and comparison (a caret right); the
third opens its arithmetic in a popover (a caret down). A line in words under a figure appears only
with a comparison ("−86% vs November").

Income and Expenses count the way Breakdown and Net worth do: a refund lowers its category's expenses
and is not income, transfers and debts are in neither, and each amount is converted at the rate of
its own date.

The third figure depends on the month. The month running now reads **Projected balance**: the
accounts in the balance now (the panel's Balance) plus what the month's plans not yet saved or
skipped will do to them, missed ones of the month too. The popover opens with the same balance as
a line through the month: each day's end, solid up to today, dotted through the plans to the last
day, where it is the figure. A missed plan counts today. When the plans take it below both today's
balance and the month-end figure, the lowest day gets a ringed dot (red when below zero) and a line
under the chart, "Lowest ahead, 28 Dec", with its amount: a month that ends well can still run out
before its income arrives. The line hides with Accounts. Under it the popover sets out
the sum: balance now, planned income, planned expenses, planned transfers (each a link to those
plans in the schedule), then the total on the month's last day. Last comes what the month has kept
so far, as a past month's Net popover has it: the net to date, and how much of it was saved and how
much is on accounts. The spending tooltip shows
the same figure from today on. It is a balance, not Budget's Safe to spend. A
transfer between two accounts in the balance changes nothing; one to or from an account outside it
(a deposit, a loan) is a planned transfer. The figure is plain ink, red when negative, and dots
while Accounts is hidden. Budget shows the same figure beside its chart.

Any other month, and any filtered one, reads **Net**, as a projection is about the whole balance:
income minus expenses minus loans, plain ink with its sign, red when negative. The popover leaves income and expenses on their cards and shows loan payments, the net and where it sits, "Saved", what reached savings accounts less what left them, and
"On accounts", the rest. Moving money between a card and a deposit changes those two and never the
net, and exchange-rate change is in neither. "Loans" is what reached loan accounts less what left
them, a payment not being an expense though the money is gone; a month that borrowed more than it
repaid reads "Borrowed". It shows once the ledger has had a loan, whatever the month.

**Spending.** The ring with its readout beside the list, half and half, the middle of the ring on the middle of the folded list. Under 38rem the list goes below the ring. The
ring grows to 260px. The list shows whole, eight lines at most, and an opened category makes it
longer. Narrow lists put percentages under amounts. The title opens Breakdown for the same
month, filters and comparison. In the card menu, "Include repayments" adds one neutral slice and row for
transfers into loans and cards with a credit limit. Its total and shares include those payments.
The checkbox starts off. Overview, Breakdown and Settings → Layout share the choice, saved on
this device and synced with Layout. The month's expense figure and its comparison include
repayments when the checkbox is on. Daily spending counts expenses alone.

**Spending by day.** One line, the running total of expenses, over a dashed one for the comparison once the
reader picks a base. The legend above the plot names only what is drawn: the month, its comparison, Planned as a dashed swatch, and
the categories picked. "Categories" at the end of the title row is a menu that ticks them. The line stops at today, its end a filled
dot over a "Today" tick, and goes on dotted through the plans still ahead and the part of each
entered budget that spending and known payments have yet to cover, spread over the days left.
Budgets cover the whole ledger, so a filtered projection counts plans alone. A transaction linked to a
plan counts once, and an overdue plan counts today.

A category picked there draws a line of its own without filtering the totals. The URL stores them in `series`.
The tooltip leads with the running total and puts the comparison and day details below it.
Today and subsequent days show the month-end estimate when the page covers the whole balance.
Hidden balances stay hidden. At rest the chart has no readout above it.

Clicking a day (or Enter on it) picks it, as `day` in the URL: a solid 1.5px rule in
`on-surface-variant`, a filled dot on the line, its tick in bold, and the list below shows that
day's transactions. Clicking it again, Esc in the chart or "Clear day" clear it.
While a day is picked the arrow keys, Home and End move it, as far as today. Dragging across the
plot, or Shift and the arrows, picks a range (`day` and `to`): its spending is shaded under the
line and the tooltip says what those days spent. A day ahead has no transactions yet: picking one
opens the schedule on it.

**Transactions.** The month's, newest first under day headings, or the picked day's, the card's
title naming it over a line of what the whole day spent, earned and the net of the two. These and the
day headings count as the chart does: refunds netted, each amount at the rate of its own date. There is no
search here: "All transactions" opens the same month and filters on Transactions, which has one. A
row opens its transaction in the editor as a sheet over the Overview (`open`, a detail in history).
The whole month scrolls in its section, 520px tall at most, virtualised, one row in the tab order and the arrows
moving it.

**Coming up.** Beside Transactions, in halves, while the two are neighbours and the column is 48rem or wider, else under
it, and laid out as they are: headings over plain rows. In the month running now:
up to three missed plans first, under Missed and how many there are, each with the day it was due under its amount, then the days to come with
how far off each is and what it plans to spend and earn, as in the schedule, whole days until about thirty rows, scrolling as the list beside it does. A row opens its day in the
schedule, where it is saved, skipped or changed, and "Schedule" opens all of it, with the same filters. The card is left
out of other months.

### Breakdown

One month, quarter or year of expenses or income, by category or payee, as a donut, trend, tiles
or bubbles, with a strip of the periods around it, the change against what it is compared with
(Compare with), what grew and fell, and the largest
transactions. Its URL is `/analytics`, so old links keep working.

The title is the period itself, as on Overview. Under it the filter row starts with a pill that says Expenses or
Income and opens a menu of the two (`T` flips it). It always has a value, so it has no ×. For expenses, the filter bar includes "Optional only", a pill of its own. It narrows the whole
page to optional categories (`optional` in the URL). On a phone the side is two segments over the page.

On a phone the page opens with Income − expenses: the period's result over two bars of one scale, left out while a filter
shows only a part. Each line of the list has a bar under it, its length read against the longest.
A category that opens nothing leads to its transactions in the period, and an opened one ends with a link to all of its own. Last is Net worth over
twelve months, which opens its page, and the screens the bar has no room for: Schedule, Projections when it is on, and
Year Wrapped in season (`MoreScreens`).

The chart's section has no title: its head is two segmented controls, the chart (Donut, By month,
Tiles, Bubbles, Cash flow) at the start and the grouping (Categories, Payees) at the end, one
press each, both in the URL as `chart` and `by`. The charts have an icon and a name; the grouping is two icons
named in their tooltips, like a list and grid switch, as the list under it shows which it is. Where the names do not fit, on a
phone, only the chosen chart is named and the grouping takes the next row. Cash flow groups by
category alone, so the grouping is not there with it.

For expenses and Cash flow, a "…" menu after them, the same as Overview's, offers "Include repayments". When on, both groupings keep credit
repayments on a line of their own. The total, period strip, comparison, trend and largest
transactions all include them. Income and optional expenses ignore the switch and hide it.

Four sections in one column: the twelve-month strip beside the month's total with its change pill and the
base's figure ("421 300 ₸ in November 2026", "… on average in Sep – Nov"), one over the other on a narrow
page; the chart with its list; "What changed vs November",
naming the base, while the period is compared with one; and Largest, eight plain rows and "All transactions · N", which counts both sides, as the list it opens does.

**Cash flow** is a Sankey of the whole period in place of the chart and its list, whichever side the page is on: income by category into one total,
then what was kept, in green, and the expense categories, largest first, then their subcategories. Spending past the
income comes in as From balance, in red. The smaller lines join Other. Each line has its name and amount beside it.
Pointing at one, or the arrow keys, lights its path and gives the exact figure and share; a click or Enter opens its
transactions. On a phone the subcategories are left out. While only some
categories or only optional ones show, the option is gone: part of the expenses against all the income is no flow.

The section's height is the same for every chart type, side and month. What changed lists
every line with anything in the six months up to the chosen one, none folded or cut, grouped by
the shape of those months: Steadily growing and Steadily falling (a straight line explains at
least half of the movement), Up and down (it does not), and Steady (the spread is under a fifth of
the average); an empty group is not shown. Within a group, the largest change first. Each row is
the line's chip and name, a sparkline of its months up to the chosen one in the line's colour, and
its change against the base (Compare with) with the percentage under it, in its money colour: green where
it is good news (less spending, more income), plain ink where it is not. One month's swing says
how much; the group says whether it is a trend. A line takes one row of the card's full width,
never a column of two, so its name is read whole. The card is as long as its lines. The rows do
not link anywhere.

While the month is running, What changed reads each of its six months cut to as many days, from
its own start day, as the running month has had, so the shapes set like against like, and its
caption says so. The strip and the trend chart show whole months.

With Quarter or Year chosen, everything above reads the same a period at a time: the strip and the
trend chart show twelve quarters or six years, What changed reads the last six quarters or years,
and Largest and "All transactions" cover the whole period. Periods before the ledger's first
transaction are not zeros: the trend's average and What changed's shapes leave them out.

### Year Wrapped

The year as a short run of full-screen cards, one finding each, over the app (`/wrapped`, `year` in
the URL, this year without it). It is for the pleasure of looking back; the exact reports are
Breakdown's and Net worth's. "2026 Wrapped" is in the command menu, and at the end of Breakdown on a phone, not in the sidebar,
from 21 December through 14 January in the reader's local calendar. It opens the year that just
ended in January. The address works year-round.

- **The cards**, in order: the cover with the year; what was kept (or overspent) with what was earned and spent; how many months
  kept something; the biggest
  category and its share; the favourite place, which is the one gone to most and not the one paid
  most, or rent would win every year; the largest purchase; the month spent most in and the quietest;
  the weekday with the most purchases and the longest run of days without one; how net worth and
  savings moved; then all the main figures together. A card with nothing to say is left out: fewer
  than three visits make no favourite, fewer than twenty purchases no habit, and months are counted or
  ranked only when three whole ones have income or spending.
- **A card** is one screen in one flat colour of its own, the same in both themes, from the short list in
  `wrapped/-lib/posters.ts`: a ground, an ink and an accent, with the app's roles set from them, so
  its buttons need no styles of their own. At the top left is one sentence in `poster`, with what it is
  about (a name, a share, a whole-unit amount) in the accent; under it at most three exact facts in
  the ink at 72%, and a legend when the picture's colours need one. Everything below is the picture. No surfaces, borders or labels beyond those.
- **The pictures** are drawn from the card's own data, as things rather than charts: the mark opening
  under the cover's sentence, whole, a smaller petal in each; piles of banknotes for earned, spent and kept, as tall as each is large (overspent,
  the two piles on dark red); the year as a flower, a petal a month as long as what it earned with what it
  spent inside, red where that was more; the year's spending as one block cut by category in their colours; a
  petal for every visit, four of them making the mark; the largest purchase on a swinging price tag,
  the ordinary ones it is worth beside it; a pile of coins for each month, the busiest in gold and the
  quietest in outline, with what one coin stands for among the facts; every day of the year as a tower
  in a city, the favourite weekday's street in front; net worth as a ridge to the edges of the screen
  with the sun over its end. They say nothing the words do not, so screen readers skip them.
- **Moving.** It plays by itself, nine seconds a card. Pills at the foot go back, pause and go on; the
  pause pill fills with the card's time, and on the last card it is Replay. Space pauses too. A tap on the first third of the
  screen goes back and on the rest goes on, as do a swipe and `←` `→`. The next card's colour opens
  from the pills over the last one, and its pieces come in within a second. Under reduced motion it
  starts paused and nothing moves. The year steps in the top corner beside ×, down to the ledger's
  first. Esc, × and Back leave to the screen it was opened from. The app's other shortcuts are off
  while it is open.
- **Comparisons** are with the year before, a running year with the same days of it, and only when
  that year was recorded from its start: against half a year everything would seem to have doubled.
- **Hidden groups** stay hidden: the net worth card is left out when any group in it is hidden.
- **The last card** is the year on one board: the months in the large tile, and a tile for each other
  finding in its card's colour. The board is itself the picture that Save image and Copy image give,
  wide on a desktop and tall below `lg`, drawn in the browser, and nothing is uploaded. Hide amounts
  turns its figures into dots.

### Net worth

`/net-worth` is one page, no tabs: everything owned and owed, then the money set aside, then loans and each balance's history. The
title is the period (the past 12 months when the URL names none), and it covers all of
the page. One currency covers all of it too, picked from a pill in the row under the header, which is there when the
savings are in more than one. There is no account
filter: the page covers the whole ledger. A figure is stated once. In order: Net worth, Savings,
Flow, Loan payoff, Balance history.

The savings are the accounts marked as savings and deposits. The reader can edit the set. With none,
the savings section says what they are and has a button to choose them.
Accounts set aside for repayments stay out even if a previous selection included them.
Everything is shown in one display currency with daily historical rates.

1. **Net worth.** The total and its change over the period as a delta pill, over a staircase of
   months, 340px tall: days up to three weeks, weeks up to three months, quarters and years over long periods.
   Each starts where the last one ended, goes up by what was
   earned and down by what was spent, and a thin last step is exchange rates and closed accounts. The axis
   starts under the lowest step, not at zero. On hover it also says what was kept (income and interest less
   expenses) and its share of what was earned. The figures under the chart are the whole period's, Kept last, and its legend.
   A step with none the other way beside it takes both columns, so the staircase has no gaps.
   Earned money and interest are green, spending ink, exchange rates blue.
2. **Savings.** The same, of the savings alone, with Edit at its head for the accounts that count: up by
   contributions, interest and other income, down by withdrawals and direct expenses, then archived accounts
   and the exchange-rate change. Contributions are transfer
   blue, as every move into savings is. On hover it also says the growth that the user did not deposit:
   interest and exchange-rate change. Each figure under it opens a sheet with its total. One
   made of transactions lists them by month, newest first, each month with its subtotal.
   Archived accounts is the balance an archived account still showed after its last transaction:
   it counts until that day and as zero after, as on the accounts panel. Its sheet lists those
   accounts with the day of their last transaction.
   Exchange-rate change has no transactions of its own, so its sheet explains it: one line on how
   it is calculated (value at the end minus value at the start, minus money moved in or out), one
   on when money counts (at the rate of the day it reached savings, not the day the currency was
   bought), and the rates' source and dates; then a section per currency held, always open, with
   its balance and rate at both ends, the rate's change and its effect; a chart of what its money
   cost against what it is worth (worth a solid ink line, cost a dashed muted one, the gap filled
   red where it lost and green where it gained, the axis from the lowest figure, not zero); the
   effect on what was held all period and on money moved during it; and the accounts. Then each
   transfer between two savings accounts
   whose conversion left a spread against the market rate, opening its transaction; then any
   rounding. A currency valued at today's rate for want of a historical one says it is
   approximate. The rows add up to the figure exactly.
   A transaction row here opens it in Transactions, on its month, with the
   filters narrowed to the list it came from: the type, the categories when every row has one,
   and the savings accounts involved (Income, Interest, Deposit).
3. **Flow.** Each account a lane as thick as its balance, with a ribbon for every transfer between two:
   blue into savings and between accounts, gold out of savings, red borrowed. Its legend names the colours
   without amounts, which Savings has. A hidden group's lanes are left out, and so is the section with one account.

**Balance history** ends the page: one
card per account group as the accounts panel groups them (cards and accounts, savings,
loans and reserves), each with its overall row,
then a row per account, largest first, each account row
starting with its glyph or bank logo as in the accounts panel. An account that held
nothing all period is left out. Show archived under a card reveals its archived accounts, each
marked Archived. The overall row includes their historical balances with the control folded. An
archived account counts up to the day of its last transaction and as zero after it, here and in
net worth, so today's figures match the accounts panel. Loan
rows are in the negative colour. Only the overall row has a line;
an account row is a filled area alone, in the same tint. Each card has its own crosshair:
hovering a row moves it across that card's rows only, and they read out that day.
A savings account's name opens a sheet (`open` in the URL): the balance, what it
is worth in the display currency with the rate's date (left out when the two are the same
currency), its value over the period as one line, and what changed it, counted as Savings
counts but for this account alone, so the parts add up to its change. Then its share of the
total, its interest rate, and a link to its transactions. The charts
draw the calendar months the period touches and count only its days; the change in net worth runs
from the evening before its first day.

### Projections

`/projections` looks ahead 1, 3, 5 or 10 years (`years` in the URL) from what is on accounts and in
savings, which is what can be lived on. It is marked Experimental, and off until the reader turns it on in
Settings, Labs: then it joins the menu after Net worth. Everything is computed in the browser.

It follows the reader's plan once next month has spending limits and income ahead: each planned month's
Budget totals, its planned transfers, and every loan until nothing is owed on it. After the last planned
month the average of the last three goes on, and what is left each month earns interest if the plan moves
money into savings. Without a plan it follows the past year: what each whole month left. Each savings
account earns the interest the reader has planned on it, which says what a renewed or new deposit pays, and
its latest rate after that; with none planned, the rate on the account; and with its term over or no rate,
what it was really paid. With neither, and fewer than three whole
months of transactions, it says so and draws nothing.

- **Accounts and savings.** The past year as a solid line, then the amount expected, dashed, inside two
  bands: 8 outcomes of 10 fall in the light one and 5 in the dark one, if months vary as they did. A
  plan is taken with as many big purchases and windfalls as the past year had beside its usual month.
  Dotted lines mark round lengths of living (a year, two), so height reads as time too. An
  amount in the future is said in three figures, since nobody knows it to the tenge. Exchange rates
  stay at today's, which the page says when an account is in another currency.
- **What it is made of** stands under it, line by line: today's money, what the plan or the past year's pace
  leaves, what came outside a plan in the past year, interest with its rate, and the reader's own events.
  Nothing here is asked: it is all known. A note names the last planned month.
- **When the loans end**, with a plan: each loan's last payment by its schedule, then the first month the money,
  with what is set aside for repayments, covers every loan, all of it spent or three months of living kept.
- **What if** lists the events the reader adds (a raise, a purchase), once or monthly, each on a switch
  so the chart answers with it and without it. Without a plan, a loan that ends inside the projection is
  offered ready-made.
- **If your income stopped** counts out how long the money lasts: a dot a day, or a week or a month
  when there are many, filled for today's money, in outline for what the expected money adds, pale for what
  it would take away.
- What the reader tries stays in this browser, out of the URL and out of settings sync, and signing
  out deletes it. A hidden group's figures are dots.

### Subscriptions

Payments in the reader's own category of subscriptions, found by its title, count at once, and other bills
stay out. Without such a category a recurring payment is only a suggestion until the reader confirms it. A
single charge there that says it is a subscription is offered as a yearly one. Group charges by payee.
Use the original charge currency for price changes and today's rates for a year at the last
price. The past twelve months use the actual debits at their dated rates. A scheduled renewal
sets the next date. A missing plan opens a draft, monthly or yearly. Marking a cancellation watches for
later charges without changing the service or its schedule. These choices sync with the settings (the
Labs group). The demo keeps its own choices in memory.

### Events

An event groups existing purchases and refunds without changing their categories. It has a name,
optional participants, a budget and, for a trip, its days: what is bought on them joins the event, except
scheduled payments and what the reader left out. Big purchases of one category close together are suggested
as an event, named after the largest. Opening the row shows the remaining budget, amounts by
category and links to the underlying transactions. Only the event is removed on deletion.
Excluding events on Breakdown applies the same filter to comparisons and linked transaction lists.
Events sync with the settings (the Labs group). The demo keeps them in memory.

### Schedule

`/schedule` is every planned operation in one agenda. They are ZenMoney's own, so its apps show the
same. The header has New plan, and the filter bar is under it; on a phone the page is reached from what is planned next on Home, and from Breakdown. The missed ones, whose day
went by with nothing recorded or skipped, stand together on top, latest first, five of them until
Show all; then the days to come, soonest first, each heading with how far off it is (for two weeks)
and what it plans to spend and earn. A row is a transaction row drawn as planned: the category's
icon in muted ink, and a missed one has the day it
was due under its amount in the caution colour.

- **Calendar.** At the agenda's right from 1280px, a button in the header below that and
  while the pane is open. A day has a dot for each operation planned or missed on it, up to four: an expense in ink,
  income green, a transfer blue, a missed one in the caution colour. Picking a day (`day`) scrolls the agenda to it and puts it on the selected
  fill; nothing is taken out of the agenda. Picking it again lets go of it, and paging the months or
  closing the calendar changes nothing.
- **One occurrence.** Clicking a recurring row opens this occurrence alone (`occurrence`) to change
  its own date or details without touching the rest of the series (moving it leaves the vacated day
  skipped so the series does not refill it), or to skip this time with Undo. Save as transaction,
  the check at a row's end, opens the transaction editor on the plan's values (dated as planned, or
  today if that is later) to check or change them; saving records the occurrence (`record`) and the
  agenda is there as it was. The row's menu has Edit this occurrence, Link an existing transaction
  (a searchable list of unlinked transactions of the same kind across the full history, the likeliest
  first and already chosen; confirming
  records the occurrence against the one chosen, which keeps its own date and details), and Skip
  this time (with Undo).
- **The series.** Edit series in the row's menu or in the occurrence editor (and clicking a one-off
  row) opens the plan with the transaction editor's fields, Repeats and First date (`plan`). Its
  title, a line under it and Delete series all say that they reach every operation still ahead. Saving writes the plan and its operations a year
  ahead, as ZenMoney's apps do; deleting a plan that something was recorded from ends it instead, so
  those transactions keep their plan. Switching between expense and income keeps only the categories
  that side lists: a plan is never a refund.

The editors open where a transaction's does: a pane in the calendar's place, a sheet below 1280px.

### Budget

`/budget` is a month's limits or the year's table. The period control
chooses between them, as a
month and a year are the period's two units: its picker opens with a Month | Year switch, and it
names and steps the month or the year. A month reads top to bottom: the month so far, Expenses, Income. A limit covers every account, so while a filter is on the budget shows
only what was recorded, and a line over it says why: no limit, no bar, nothing left. Budgets are
ZenMoney's own, so its apps show the same.

With Include repayments on, the monthly and yearly budgets show credit repayments on their own
row. Its plan comes from transfers in Schedule, and its actual comes from recorded repayments.
Safe to spend and its chart reserve the cash for the repayments still ahead.

Archived categories start folded in the monthly cards and year table. Show archived reveals
their rows, marked Archived. Budget totals include the same historical amounts with those rows
folded.

- **The month so far.** One section. On the left, income and spending day by day, solid to today and dotted
  through the plans and what the limits still hold. On the right, the figures, which are its legend: in the month
  running now Safe to spend first, the month's income, planned income included, less what was spent and what
  plans and limits still hold, until the month's last day, and that over the days left; then what it is made
  of, and the projected balance. When nothing is left it reads Short, in the negative colour, with no daily
  figure. A month ahead reads the same way, all of it planned. A past month leads with what was kept. A filter hides the section.
  Spending is filled under its line and what is planned is dotted in the line's own colour.
  On a phone the page goes as the iPhone app's does (`PhoneMonth`): the chart with twelve months as bars under it, each a way to
  its month, in place of a period in the header; Income and Expenses against the month before (`FigureTabs`), which are also the switch (`kind`): the one that is on
  stands on a fill, the chart brings it forward and the list under it is that side's; a quiet line with what is safe to
  spend, in the month that is running only; and Kept, with its share of the income, first in the list in the style of its
  categories.
- **Expenses and Income.** A table each, both in view, with what is left of all the limits at the end
  of the title's row. A category is one 44px line: chip and name, bar, Spent, Left, Limit (Received, To
  go, Planned in income), the figures lined up whatever a row is indented by. Its name opens the
  month's transactions in it. On a page narrower than 48rem the table keeps two columns of figures,
  Spent and Limit, and the bar goes under the name with what is left at its end.
  - On a phone a category is a line of its own (`BudgetFold`): its icon and name with what is left of its limit, the bar,
    then what was counted of the limit. Limits on some subcategories are read against what was counted in those.
    A press opens its subcategories, each with what it took, its limit to type, Cover where it is
    overspent and Finish where unused plans or open planned operations remain; a name there opens its transactions.
  - Subcategories fold into their category, which opens by itself only when folding would hide a limit
    or something overspent. What was recorded on the category itself is a line of its own among them. A
    category with limits on only some of its subcategories shows its sum, with no limit and no bar.
  - Categories without a limit, and what has no category, are one row at the end in the style of a category, Unplanned, with their sum. It
    unfolds in place; on a phone it opens a screen of its own (`/budget/unplanned`).
  - The limit is a field and looks like one, filled and as wide as its column (`Input` `figure`), as a
    plan is in the year's table; a sum beside them that cannot be typed has no fill. It is saved on Enter or on leaving it. An empty field means ZenMoney's unlocked plan, the month's planned
    operations in that category, shown as the placeholder; with none, it says Set limit.
  - The bar is what was taken of the limit, with a mark for today. Over the limit, the bar is what was
    spent, the part past the limit in red, and Left is negative in red. Cover and Finish sit in a column
    of their own after Limit while something can be covered or finished (under the limit on a phone):
    Cover raises an overspent limit to what was spent, and Finish (for the current or a past month)
    closes remaining unused limits to what was recorded and skips open planned operations of the month
    without raising overspent limits. Cover all and Finish month sit under the total and apply to the
    whole side. Both actions offer Undo in a toast. Income short of its plan is not overspending: To go is in plain
    ink, and green once more came in.
- **Year.** The year's budget as one table (`year`, `←` `→`).
  Income, then expenses, each a total row that folds its categories away, and income less
  expenses at the foot; the twelve months across. A month up to this one has Plan, Actual and
  Left; a month ahead has Plan only. Left shows only against a plan: what is left of it in
  expenses, negative when overspent; in income, what is still to come in plain ink, or what came
  in over it in green. Left counts only what the plans cover, as in Budget, so a total's Left is not
  its Plan less its Actual while something has no plan. A rule opens each month, this month's in the
  primary colour, and the table opens on last month and this one. The table takes the page's full width. The category column stays put while the months scroll. No
  figure is ever cut: the figure columns share the width of the year's longest figure, the
  category column takes the width left over after the whole columns that fit, and the months snap
  to a column as they scroll. Figures leave the currency out; the card
  names it once ("Amounts in KZT"). Each plan cell is the Budget field in the table's `cell` look,
  and its context menu copies the plan, typed or unlocked, to the next month or to every month
  left in the year.

### Settings

One screen: the list of sections stays on the left and the open one is on the right, under its name in
`headline`. Categories, Payees and Banks are sections like the rest, each at its own route. On a phone
the list is the page and a section opens over it, its name as the title after a way back. Item labels are
regular weight, so none reads as the section's name. About, last, has the version and the source. Keyboard is left out in the phone layout and on a
touch-first device. Labs lists experimental screens (`LABS` in `lib/layout.ts`), each a switch with one
line on what it shows, off at first; a link to one that is off opens Labs.

### Currency and month

ZenMoney's main currency and the day months start on are settings of the ZenMoney user, so its apps see a
change made here. They are first in Settings' "Currency and month" section, with how amounts are written (Currency format, kept on the device) between them. Main currency is a combobox over
ZenMoney's currencies, each "KZT · Kazakhstani Tenge", typed to filter. Month starts on day is a stepper, −
and + around the day (1–31), which can also be typed. Each saves when picked, with no Save button; every
total, period and month on every screen follows at once, and a change ZenMoney refuses is undone with a toast.

### Categories and payees

ZenMoney's category and payee lists, edited in place, so its apps see the same. They are kept
rarely, so they are not in the sidebar: two sections of Settings, `/settings/categories` and
`/settings/payees`, also in the command menu.

- **Categories.** One card listing active categories as ZenMoney nests them, one level deep: top-level
  categories by name, each with its subcategories by name indented under its icon. A row is the
  category's icon, its name, and a second line with where it is offered (Expenses, Income, or Not
  offered). Show archived reveals archived categories with
  faded rows marked Archived. New sits at the end of the title row.
- **Payees.** ZenMoney's payee records only: a payee typed into one transaction without a record
  is not one and is not listed. A search at the end of the title row (`q`, `/` focuses it), then a
  card with the payees by name, case aside, so duplicates sit next to each other; the search
  matches the name and the bank's wording. Each row is the payee's logo, or its
  initial when it has none, and the name. The list can run to thousands, so it is
  virtualised and scrolls with the page, one row in the tab order and the arrows moving it.
- **The count** at the end of a row says how many transactions the category or payee has over all
  time, under an "All time" heading, and opens them in Transactions. It counts what that filter
  finds, so the two numbers agree: a category with its subcategories, a payee by name. At zero it
  is plain text.
- **The editor** is a sheet from the right (`EditorSheet`, the pane's width, the whole screen on a
  phone), open while `open` holds the record's id (or `new`): a link opens it, Back, Esc, × or a
  click outside close it. A category has its name beside its live chip, its parent (top level, or
  locked there while it has subcategories), its icon (a grid of ours for ZenMoney's ids in its colour,
  No icon first), its colour (Automatic, the parent's or a palette one, then ZenMoney colours; a
  colour another client set stays a choice), and switches for offering it on expenses and income
  and counting it in those budgets. A payee has its name and how many transactions use it. Save
  (`⌘↵`) and Delete are the footer; Merge into… sits at the end of the fields, apart, since it
  cannot be undone.
- **Delete** asks first and says what happens: the transactions that use it stay with their
  amounts. A deleted category is taken off them (one left with no category is uncategorised) and
  off planned operations, its subcategories go with it, named in the question, and ZenMoney drops
  its budgets. A deleted payee is unlinked and its name stays on them as plain payee text.
- **Merge into…** picks the other category or payee in a dialog that states the count first. A
  category's transactions and planned operations take the target in its place, its subcategories
  move under the target (so only a top-level target is offered then), and its budgets add to the
  target's month by month. A payee's transactions link to the target, and a payee text that was
  its name takes the target's. The merged record is then deleted. Every delete and merge is one
  save: ZenMoney takes all of it, or it is undone here and a toast says so.

### Sign in

`/connect` is one narrow column under the mark: the title, then where the data is kept, a
full-width segmented control, ZenMoney or AqMoney (`backend=aqmoney` in the URL), then that
choice's sign-in, then the demo as a quiet line.

- **ZenMoney** is the token field, Sign in, and the disabled Sign in with ZenMoney.
- **AqMoney** is a muted line on what it means, then Sign in, primary, and Create account, outline.
  Both leave for the server's own pages, so the password is never typed into the app.
- **The server's pages** (`apps/server/src/oauth/pages.ts`) repeat this screen without a script: the
  mark, the title with a muted line, the fields and one large button in the same column, in the
  same colours, light or dark by the system, in the language the app was in. Sign in is email and
  password. Create account is email, password (10 characters at least) and main currency. Each
  links to the other in a quiet line. A refusal is a tinted red block above the button. Another app
  that asks for access is named, and after the sign-in Allow access asks with Deny, outline, and
  Allow, primary; AqMoney itself is not asked about.
- **Back from the server** (`/connect/callback`) shows a spinner line while the sign-in completes.
  An account made just now first asks: "Your account is ready", then Import from ZenMoney (a title
  line, a muted paragraph on what it copies and that the token goes to the server once and is not
  kept, the token field, Import), "or", and Start from scratch, outline. Either opens the app on a
  full sync. A refused import says why in an Alert above Import. An account that already existed
  opens straight away.

### Token

The ZenMoney token this browser keeps, for signing in to another client, is a field in Settings → Account: its
name, one line saying it opens the account, never expires and is not to be shared, and Show at the end. Show turns
into Hide and reveals the token under it on a `muted` line in the monospace face, selectable as a whole, with Copy
beside it (under it on a phone) that reads Copied for two seconds. The token is read from storage only when
shown and is dropped when hidden, when the section is left and when the tab is hidden; it never enters the URL,
the title, history state or a log. The demo and an AqMoney server have no ZenMoney sign-in token, so the field is
not there. The command menu opens the section.

### Link with ZenMoney

On an AqMoney server Settings has one more card, under Sync, "Link with ZenMoney". Two rows:

- **Also write to ZenMoney**, a checkbox with its label and a muted description saying every change
  is also sent to ZenMoney from this browser, that changes made in ZenMoney come here (a deletion is
  shown first), and that the ZenMoney token is kept here until it is
  turned off or the reader signs out. It is off by default. Ticking it opens a dialog with the token
  field and Cancel and Turn on; one ZenMoney request proves the token before anything is kept, and a
  refusal is an Alert in the dialog. Unticking turns it off and deletes the token at once. The same
  checkbox is offered under the token field of the import form, and applies after the import.
- **Sync with ZenMoney**, a `secondary` button at the end of a muted line saying what it does. It
  opens a dialog: the token field (not asked when Also write to ZenMoney holds a token) and Compare,
  which runs a dry run. The dialog then states "Send N to ZenMoney, receive M from ZenMoney, K
  skipped", with a small table of transactions, accounts, categories, payees, planned operations and
  deletions, one column each way, kinds with nothing left out, and a line that Confirm writes to both
  accounts. Confirm runs it and the dialog says what was sent and received. When nothing goes either
  way the dialog says both sides are in step and only Close is left. A failure is an Alert naming the
  reason.

While Also write to ZenMoney is on, the app's sync also brings ZenMoney's changes here without a
dialog. When ZenMoney deleted something that is still here nothing is applied: the card opens with a
default Alert (warning icon, the line that ZenMoney deleted something, a `secondary` small Review
button that opens Sync with ZenMoney), and the sync status (Settings' Sync card, the sidebar button's
tooltip) carries the same line. The sidebar's sync button also takes a `caution` dot, and pressing it
opens Sync with ZenMoney instead of syncing (a failed sync keeps Retry). When ZenMoney missed a
change the status adds a quiet muted line: ZenMoney is behind, use Sync with ZenMoney. If ZenMoney
refuses the token the line says writing stopped and the checkbox is off.

### iPhone app

The app (`apps/mobile`) has its own layout, not the web's phone page. Colour, type, icons, category
circles and wording are the ones above; sheets, menus, pickers, swipes and haptics are iOS's own.
It follows the text size set in iOS, up to 1.6 times for reading text and less for what stands in a
fixed place.

**One style.** A screen is a grey page of white cards (black and dark grey in the dark), as in iOS's own
Settings. A small grey heading stands over a card, with its figure at the end; rows are at least 44
points high, with a hairline from where their text starts. A sheet has a round close button on the
left and its title in the middle, and what finishes it is a full-width button at the bottom. A tab has
no title of its own: the bar below already names it.

**Footer.** A pill floats over the end of every tab: Accounts, Budget, Analytics, Net worth, in the web's
filled icons, the open one on a darker ground. A round plus of the same height stands beside it at the
thumb's end and opens the form. Both are the system's glass on iOS 26 and nearly solid before it. Tapping
the open tab again goes to the top.

**Accounts** opens first. Its one header has the mark on the left, search and the settings gear on the
right; the search field takes their place while it is open. Under it: Balance and a row of round account
buttons. A tap on Balance opens a sheet with every group. Then a card with what is planned next, which opens Schedule
and says in grey how many plans were missed, what narrows the list, and every transaction, a card a day. A tap on an
account narrows the list and the figure in place, a second tap clears it, holding it opens its settings, and dragging it from there gives it another place. An account opened from the sheet joins the row while
it is open. A swipe left on a row deletes it at once, with Undo. Schedule draws its plans the same way.
Settings is a sheet over it all, with the screens inside it opening in the same sheet.
Payments from Shortcuts that need a look are one line over the lists, with their number and Review, which
opens Automation in Settings. Automation installs ready-made Apple Pay and bank-notification shortcuts,
matches cards to accounts automatically, and remembers any card linked by hand. Waiting payments say why
they wait, and a tap offers what to do with each.

**The form** is one, for adding and for editing: the kind, the amount on our own keypad with arithmetic,
four likely categories and All in one row that does not scroll, then rows with the label on the left and
the value on the right (with up to three likely payees under Payee once a category or amount is entered).
Scrolling puts the keypad away. Save stays at the bottom.

**Budget.** A chart of income and spending opens the page, spending red where it runs above income and the
plans ahead dotted, with the months as bars right under it. The day under the finger is said over the chart.
Income and Expenses under them, each against the month before, are the switch: the one that is on stands on a
fill, the chart brings it forward and the list has it by category. In the month that is running a
quiet line under them says what is safe to spend. Kept, with its share of the income, is the first row of the
list, in the style of its categories; what no limit covers is its last, Unplanned, which opens on a screen of its own
(with no limit at all the list has it all in place). Subcategories always stand under their category, each with its own limit. Amounts
have no cents here.

**A category** opens on its own page: its bar, its limit, which a tap edits, all its subcategories, what is
still to be paid and the month's transactions. Plus there starts a transaction in it. The limit's sheet
offers what was spent as the amount.

**Analytics** is for a glance, not for reading: no lists. The month is a ring of its categories with the
total in the middle, twelve months as bars in the same colours, the categories as round buttons, and Kept:
the income as one bar with what is left of it in green. A category picked takes over the middle and the
bars, and a row in place of Kept opens it.

**Net worth.** The total and its change over the period as a delta pill, over a staircase of
months, 340px tall: days up to three weeks, weeks up to three months, quarters and years over long periods.
Each starts where the last one ended, goes up by what was
earned and down by what was spent, and a thin last step is exchange rates and closed accounts. The axis
starts under the lowest step, not at zero. On hover it also says what was kept (income and interest less
expenses) and its share of what was earned. The figures under the chart are the whole period's, Kept last, and its legend.
A step with none the other way beside it takes both columns, so the staircase has no gaps.
Earned money and interest are green, spending ink, exchange rates blue. 2. **Savings.** The same, of the savings alone, with Edit at its head for the accounts that count: up by
contributions, interest and other income, down by withdrawals and direct expenses, then archived accounts
and the exchange-rate change. Contributions are transfer
blue, as every move into savings is. On hover it also says the growth that the user did not deposit:
interest and exchange-rate change. Each figure under it opens a sheet with its total. One
made of transactions lists them by month, newest first, each month with its subtotal.
Archived accounts is the balance an archived account still showed after its last transaction:
it counts until that day and as zero after, as on the accounts panel. Its sheet lists those
accounts with the day of their last transaction.
Exchange-rate change has no transactions of its own, so its sheet explains it: one line on how
it is calculated (value at the end minus value at the start, minus money moved in or out), one
on when money counts (at the rate of the day it reached savings, not the day the currency was
bought), and the rates' source and dates; then a section per currency held, always open, with
its balance and rate at both ends, the rate's change and its effect; a chart of what its money
cost against what it is worth (worth a solid ink line, cost a dashed muted one, the gap filled
red where it lost and green where it gained, the axis from the lowest figure, not zero); the
effect on what was held all period and on money moved during it; and the accounts. Then each
transfer between two savings accounts
whose conversion left a spread against the market rate, opening its transaction; then any
rounding. A currency valued at today's rate for want of a historical one says it is
approximate. The rows add up to the figure exactly.
A transaction row here opens it in Transactions, on its month, with the
filters narrowed to the list it came from: the type, the categories when every row has one,
and the savings accounts involved (Income, Interest, Deposit). 3. **Flow.** Each account a lane as thick as its balance, with a ribbon for every transfer between two:
blue into savings and between accounts, gold out of savings, red borrowed. Its legend names the colours
without amounts, which Savings has. A hidden group's lanes are left out, and so is the section with one account.

**Balance history** ends the page: one
card per account group as the accounts panel groups them (cards and accounts, savings,
loans and reserves), each with its overall row,
then a row per account, largest first, each account row
starting with its glyph or bank logo as in the accounts panel. An account that held
nothing all period is left out. Show archived under a card reveals its archived accounts, each
marked Archived. The overall row includes their historical balances with the control folded. An
archived account counts up to the day of its last transaction and as zero after it, here and in
net worth, so today's figures match the accounts panel. Loan
rows are in the negative colour. Only the overall row has a line;
an account row is a filled area alone, in the same tint. Each card has its own crosshair:
hovering a row moves it across that card's rows only, and they read out that day.
A savings account's name opens a sheet (`open` in the URL): the balance, what it
is worth in the display currency with the rate's date (left out when the two are the same
currency), its value over the period as one line, and what changed it, counted as Savings
counts but for this account alone, so the parts add up to its change. Then its share of the
total, its interest rate, and a link to its transactions. The charts
draw the calendar months the period touches and count only its days; the change in net worth runs
from the evening before its first day.

### Projections

`/projections` looks ahead 1, 3, 5 or 10 years (`years` in the URL) from what is on accounts and in
savings, which is what can be lived on. It is marked Experimental, and off until the reader turns it on in
Settings, Labs: then it joins the menu after Net worth. Everything is computed in the browser.

It follows the reader's plan once next month has spending limits and income ahead: each planned month's
Budget totals, its planned transfers, and every loan until nothing is owed on it. After the last planned
month the average of the last three goes on, and what is left each month earns interest if the plan moves
money into savings. Without a plan it follows the past year: what each whole month left. Each savings
account earns the interest the reader has planned on it, which says what a renewed or new deposit pays, and
its latest rate after that; with none planned, the rate on the account; and with its term over or no rate,
what it was really paid. With neither, and fewer than three whole
months of transactions, it says so and draws nothing.

- **Accounts and savings.** The past year as a solid line, then the amount expected, dashed, inside two
  bands: 8 outcomes of 10 fall in the light one and 5 in the dark one, if months vary as they did. A
  plan is taken with as many big purchases and windfalls as the past year had beside its usual month.
  Dotted lines mark round lengths of living (a year, two), so height reads as time too. An
  amount in the future is said in three figures, since nobody knows it to the tenge. Exchange rates
  stay at today's, which the page says when an account is in another currency.
- **What it is made of** stands under it, line by line: today's money, what the plan or the past year's pace
  leaves, what came outside a plan in the past year, interest with its rate, and the reader's own events.
  Nothing here is asked: it is all known. A note names the last planned month.
- **When the loans end**, with a plan: each loan's last payment by its schedule, then the first month the money,
  with what is set aside for repayments, covers every loan, all of it spent or three months of living kept.
- **What if** lists the events the reader adds (a raise, a purchase), once or monthly, each on a switch
  so the chart answers with it and without it. Without a plan, a loan that ends inside the projection is
  offered ready-made.
- **If your income stopped** counts out how long the money lasts: a dot a day, or a week or a month
  when there are many, filled for today's money, in outline for what the expected money adds, pale for what
  it would take away.
- What the reader tries stays in this browser, out of the URL and out of settings sync, and signing
  out deletes it. A hidden group's figures are dots.

### Schedule

`/schedule` is every planned operation in one agenda. They are ZenMoney's own, so its apps show the
same. The header has New plan, and the filter bar is under it; on a phone the page is reached from what is planned next on Home, and from Breakdown. The missed ones, whose day
went by with nothing recorded or skipped, stand together on top, latest first, five of them until
Show all; then the days to come, soonest first, each heading with how far off it is (for two weeks)
and what it plans to spend and earn. A row is a transaction row drawn as planned: the category's
icon in muted ink, and a missed one has the day it
was due under its amount in the caution colour.

- **Calendar.** At the agenda's right from 1280px, a button in the header below that and
  while the pane is open. A day has a dot for each operation planned or missed on it, up to four: an expense in ink,
  income green, a transfer blue, a missed one in the caution colour. Picking a day (`day`) scrolls the agenda to it and puts it on the selected
  fill; nothing is taken out of the agenda. Picking it again lets go of it, and paging the months or
  closing the calendar changes nothing.
- **One occurrence.** Clicking a recurring row opens this occurrence alone (`occurrence`) to change
  its own date or details without touching the rest of the series (moving it leaves the vacated day
  skipped so the series does not refill it), or to skip this time with Undo. Save as transaction,
  the check at a row's end, opens the transaction editor on the plan's values (dated as planned, or
  today if that is later) to check or change them; saving records the occurrence (`record`) and the
  agenda is there as it was. The row's menu has Edit this occurrence, Link an existing transaction
  (a searchable list of unlinked transactions of the same kind across the full history, the likeliest
  first and already chosen; confirming
  records the occurrence against the one chosen, which keeps its own date and details), and Skip
  this time (with Undo).
- **The series.** Edit series in the row's menu or in the occurrence editor (and clicking a one-off
  row) opens the plan with the transaction editor's fields, Repeats and First date (`plan`). Its
  title, a line under it and Delete series all say that they reach every operation still ahead. Saving writes the plan and its operations a year
  ahead, as ZenMoney's apps do; deleting a plan that something was recorded from ends it instead, so
  those transactions keep their plan. Switching between expense and income keeps only the categories
  that side lists: a plan is never a refund.

The editors open where a transaction's does: a pane in the calendar's place, a sheet below 1280px.

### Budget

`/budget` is a month's limits or the year's table. The period control
chooses between them, as a
month and a year are the period's two units: its picker opens with a Month | Year switch, and it
names and steps the month or the year. A month reads top to bottom: the month so far, Expenses, Income. A limit covers every account, so while a filter is on the budget shows
only what was recorded, and a line over it says why: no limit, no bar, nothing left. Budgets are
ZenMoney's own, so its apps show the same.

With Include repayments on, the monthly and yearly budgets show credit repayments on their own
row. Its plan comes from transfers in Schedule, and its actual comes from recorded repayments.
Safe to spend and its chart reserve the cash for the repayments still ahead.

Archived categories start folded in the monthly cards and year table. Show archived reveals
their rows, marked Archived. Budget totals include the same historical amounts with those rows
folded.

- **The month so far.** One section. On the left, income and spending day by day, solid to today and dotted
  through the plans and what the limits still hold. On the right, the figures, which are its legend: in the month
  running now Safe to spend first, the month's income, planned income included, less what was spent and what
  plans and limits still hold, until the month's last day, and that over the days left; then what it is made
  of, and the projected balance. When nothing is left it reads Short, in the negative colour, with no daily
  figure. A month ahead reads the same way, all of it planned. A past month leads with what was kept. A filter hides the section.
  Spending is filled under its line and what is planned is dotted in the line's own colour.
  On a phone the page goes as the iPhone app's does (`PhoneMonth`): the chart with twelve months as bars under it, each a way to
  its month, in place of a period in the header; Income and Expenses against the month before (`FigureTabs`), which are also the switch (`kind`): the one that is on
  stands on a fill, the chart brings it forward and the list under it is that side's; a quiet line with what is safe to
  spend, in the month that is running only; and Kept, with its share of the income, first in the list in the style of its
  categories.
- **Expenses and Income.** A table each, both in view, with what is left of all the limits at the end
  of the title's row. A category is one 44px line: chip and name, bar, Spent, Left, Limit (Received, To
  go, Planned in income), the figures lined up whatever a row is indented by. Its name opens the
  month's transactions in it. On a page narrower than 48rem the table keeps two columns of figures,
  Spent and Limit, and the bar goes under the name with what is left at its end.
  - On a phone a category is a line of its own (`BudgetFold`): its icon and name with what is left of its limit, the bar,
    then what was counted of the limit. Limits on some subcategories are read against what was counted in those.
    A press opens its subcategories, each with what it took, its limit to type, Cover where it is
    overspent and Finish where unused plans or open planned operations remain; a name there opens its transactions.
  - Subcategories fold into their category, which opens by itself only when folding would hide a limit
    or something overspent. What was recorded on the category itself is a line of its own among them. A
    category with limits on only some of its subcategories shows its sum, with no limit and no bar.
  - Categories without a limit, and what has no category, are one row at the end in the style of a category, Unplanned, with their sum. It
    unfolds in place; on a phone it opens a screen of its own (`/budget/unplanned`).
  - The limit is a field and looks like one, filled and as wide as its column (`Input` `figure`), as a
    plan is in the year's table; a sum beside them that cannot be typed has no fill. It is saved on Enter or on leaving it. An empty field means ZenMoney's unlocked plan, the month's planned
    operations in that category, shown as the placeholder; with none, it says Set limit.
  - The bar is what was taken of the limit, with a mark for today. Over the limit, the bar is what was
    spent, the part past the limit in red, and Left is negative in red. Cover and Finish sit in a column
    of their own after Limit while something can be covered or finished (under the limit on a phone):
    Cover raises an overspent limit to what was spent, and Finish (for the current or a past month)
    closes remaining unused limits to what was recorded and skips open planned operations of the month
    without raising overspent limits. Cover all and Finish month sit under the total and apply to the
    whole side. Both actions offer Undo in a toast. Income short of its plan is not overspending: To go is in plain
    ink, and green once more came in.
- **Year.** The year's budget as one table (`year`, `←` `→`).
  Income, then expenses, each a total row that folds its categories away, and income less
  expenses at the foot; the twelve months across. A month up to this one has Plan, Actual and
  Left; a month ahead has Plan only. Left shows only against a plan: what is left of it in
  expenses, negative when overspent; in income, what is still to come in plain ink, or what came
  in over it in green. Left counts only what the plans cover, as in Budget, so a total's Left is not
  its Plan less its Actual while something has no plan. A rule opens each month, this month's in the
  primary colour, and the table opens on last month and this one. The table takes the page's full width. The category column stays put while the months scroll. No
  figure is ever cut: the figure columns share the width of the year's longest figure, the
  category column takes the width left over after the whole columns that fit, and the months snap
  to a column as they scroll. Figures leave the currency out; the card
  names it once ("Amounts in KZT"). Each plan cell is the Budget field in the table's `cell` look,
  and its context menu copies the plan, typed or unlocked, to the next month or to every month
  left in the year.

### Settings

One screen: the list of sections stays on the left and the open one is on the right, under its name in
`headline`. Categories, Payees and Banks are sections like the rest, each at its own route. On a phone
the list is the page and a section opens over it, its name as the title after a way back. Item labels are
regular weight, so none reads as the section's name. About, last, has the version and the source. Keyboard is left out in the phone layout and on a
touch-first device. Labs lists experimental screens (`LABS` in `lib/layout.ts`), each a switch with one
line on what it shows, off at first; a link to one that is off opens Labs.

### Currency and month

ZenMoney's main currency and the day months start on are settings of the ZenMoney user, so its apps see a
change made here. They are first in Settings' "Currency and month" section, with how amounts are written (Currency format, kept on the device) between them. Main currency is a combobox over
ZenMoney's currencies, each "KZT · Kazakhstani Tenge", typed to filter. Month starts on day is a stepper, −
and + around the day (1–31), which can also be typed. Each saves when picked, with no Save button; every
total, period and month on every screen follows at once, and a change ZenMoney refuses is undone with a toast.

### Categories and payees

ZenMoney's category and payee lists, edited in place, so its apps see the same. They are kept
rarely, so they are not in the sidebar: two sections of Settings, `/settings/categories` and
`/settings/payees`, also in the command menu.

- **Categories.** One card listing active categories as ZenMoney nests them, one level deep: top-level
  categories by name, each with its subcategories by name indented under its icon. A row is the
  category's icon, its name, and a second line with where it is offered (Expenses, Income, or Not
  offered). Show archived reveals archived categories with
  faded rows marked Archived. New sits at the end of the title row.
- **Payees.** ZenMoney's payee records only: a payee typed into one transaction without a record
  is not one and is not listed. A search at the end of the title row (`q`, `/` focuses it), then a
  card with the payees by name, case aside, so duplicates sit next to each other; the search
  matches the name and the bank's wording. Each row is the payee's logo, or its
  initial when it has none, and the name. The list can run to thousands, so it is
  virtualised and scrolls with the page, one row in the tab order and the arrows moving it.
- **The count** at the end of a row says how many transactions the category or payee has over all
  time, under an "All time" heading, and opens them in Transactions. It counts what that filter
  finds, so the two numbers agree: a category with its subcategories, a payee by name. At zero it
  is plain text.
- **The editor** is a sheet from the right (`EditorSheet`, the pane's width, the whole screen on a
  phone), open while `open` holds the record's id (or `new`): a link opens it, Back, Esc, × or a
  click outside close it. A category has its name beside its live chip, its parent (top level, or
  locked there while it has subcategories), its icon (a grid of ours for ZenMoney's ids in its colour,
  No icon first), its colour (Automatic, the parent's or a palette one, then ZenMoney colours; a
  colour another client set stays a choice), and switches for offering it on expenses and income
  and counting it in those budgets. A payee has its name and how many transactions use it. Save
  (`⌘↵`) and Delete are the footer; Merge into… sits at the end of the fields, apart, since it
  cannot be undone.
- **Delete** asks first and says what happens: the transactions that use it stay with their
  amounts. A deleted category is taken off them (one left with no category is uncategorised) and
  off planned operations, its subcategories go with it, named in the question, and ZenMoney drops
  its budgets. A deleted payee is unlinked and its name stays on them as plain payee text.
- **Merge into…** picks the other category or payee in a dialog that states the count first. A
  category's transactions and planned operations take the target in its place, its subcategories
  move under the target (so only a top-level target is offered then), and its budgets add to the
  target's month by month. A payee's transactions link to the target, and a payee text that was
  its name takes the target's. The merged record is then deleted. Every delete and merge is one
  save: ZenMoney takes all of it, or it is undone here and a toast says so.

### Sign in

`/connect` is one narrow column under the mark: the title, then where the data is kept, a
full-width segmented control, ZenMoney or AqMoney (`backend=aqmoney` in the URL), then that
choice's sign-in, then the demo as a quiet line.

- **ZenMoney** is the token field, Sign in, and the disabled Sign in with ZenMoney.
- **AqMoney** is a muted line on what it means, then Sign in, primary, and Create account, outline.
  Both leave for the server's own pages, so the password is never typed into the app.
- **The server's pages** (`apps/server/src/oauth/pages.ts`) repeat this screen without a script: the
  mark, the title with a muted line, the fields and one large button in the same column, in the
  same colours, light or dark by the system, in the language the app was in. Sign in is email and
  password. Create account is email, password (10 characters at least) and main currency. Each
  links to the other in a quiet line. A refusal is a tinted red block above the button. Another app
  that asks for access is named, and after the sign-in Allow access asks with Deny, outline, and
  Allow, primary; AqMoney itself is not asked about.
- **Back from the server** (`/connect/callback`) shows a spinner line while the sign-in completes.
  An account made just now first asks: "Your account is ready", then Import from ZenMoney (a title
  line, a muted paragraph on what it copies and that the token goes to the server once and is not
  kept, the token field, Import), "or", and Start from scratch, outline. Either opens the app on a
  full sync. A refused import says why in an Alert above Import. An account that already existed
  opens straight away.

### Token

The ZenMoney token this browser keeps, for signing in to another client, is a field in Settings → Account: its
name, one line saying it opens the account, never expires and is not to be shared, and Show at the end. Show turns
into Hide and reveals the token under it on a `muted` line in the monospace face, selectable as a whole, with Copy
beside it (under it on a phone) that reads Copied for two seconds. The token is read from storage only when
shown and is dropped when hidden, when the section is left and when the tab is hidden; it never enters the URL,
the title, history state or a log. The demo and an AqMoney server have no ZenMoney sign-in token, so the field is
not there. The command menu opens the section.

### Link with ZenMoney

On an AqMoney server Settings has one more card, under Sync, "Link with ZenMoney". Two rows:

- **Also write to ZenMoney**, a checkbox with its label and a muted description saying every change
  is also sent to ZenMoney from this browser, that changes made in ZenMoney come here (a deletion is
  shown first), and that the ZenMoney token is kept here until it is
  turned off or the reader signs out. It is off by default. Ticking it opens a dialog with the token
  field and Cancel and Turn on; one ZenMoney request proves the token before anything is kept, and a
  refusal is an Alert in the dialog. Unticking turns it off and deletes the token at once. The same
  checkbox is offered under the token field of the import form, and applies after the import.
- **Sync with ZenMoney**, a `secondary` button at the end of a muted line saying what it does. It
  opens a dialog: the token field (not asked when Also write to ZenMoney holds a token) and Compare,
  which runs a dry run. The dialog then states "Send N to ZenMoney, receive M from ZenMoney, K
  skipped", with a small table of transactions, accounts, categories, payees, planned operations and
  deletions, one column each way, kinds with nothing left out, and a line that Confirm writes to both
  accounts. Confirm runs it and the dialog says what was sent and received. When nothing goes either
  way the dialog says both sides are in step and only Close is left. A failure is an Alert naming the
  reason.

While Also write to ZenMoney is on, the app's sync also brings ZenMoney's changes here without a
dialog. When ZenMoney deleted something that is still here nothing is applied: the card opens with a
default Alert (warning icon, the line that ZenMoney deleted something, a `secondary` small Review
button that opens Sync with ZenMoney), and the sync status (Settings' Sync card, the sidebar button's
tooltip) carries the same line. The sidebar's sync button also takes a `caution` dot, and pressing it
opens Sync with ZenMoney instead of syncing (a failed sync keeps Retry). When ZenMoney missed a
change the status adds a quiet muted line: ZenMoney is behind, use Sync with ZenMoney. If ZenMoney
refuses the token the line says writing stopped and the checkbox is off.

### iPhone app

The app (`apps/mobile`) has its own layout, not the web's phone page. Colour, type, icons, category
circles and wording are the ones above; sheets, menus, pickers, swipes and haptics are iOS's own.
It follows the text size set in iOS, up to 1.6 times for reading text and less for what stands in a
fixed place.

**One style.** A screen is a grey page of white cards (black and dark grey in the dark), as in iOS's own
Settings. A small grey heading stands over a card, with its figure at the end; rows are at least 44
points high, with a hairline from where their text starts. A sheet has a round close button on the
left and its title in the middle, and what finishes it is a full-width button at the bottom. A tab has
no title of its own: the bar below already names it.

**Footer.** A pill floats over the end of every tab: Accounts, Budget, Analytics, Net worth, in the web's
filled icons, the open one on a darker ground. A round plus of the same height stands beside it at the
thumb's end and opens the form. Both are the system's glass on iOS 26 and nearly solid before it. Tapping
the open tab again goes to the top.

**Accounts** opens first. Its one header has the mark on the left, search and the settings gear on the
right; the search field takes their place while it is open. Under it: Balance and a row of round account
buttons. A tap on Balance opens a sheet with every group. Then a card with what is planned next, which opens Schedule
and says in grey how many plans were missed, what narrows the list, and every transaction, a card a day. A tap on an
account narrows the list and the figure in place, a second tap clears it, holding it opens its settings, and dragging it from there gives it another place. An account opened from the sheet joins the row while
it is open. A swipe left on a row deletes it at once, with Undo. Schedule draws its plans the same way.
Settings is a sheet over it all, with the screens inside it opening in the same sheet.
Payments from Shortcuts that need a look are one line over the lists, with their number and Review, which
opens Automation in Settings. Automation installs ready-made Apple Pay and bank-notification shortcuts,
matches cards to accounts automatically, and remembers any card linked by hand. Waiting payments say why
they wait, and a tap offers what to do with each.

**The form** is one, for adding and for editing: the kind, the amount on our own keypad with arithmetic,
four likely categories and All in one row that does not scroll, then rows with the label on the left and
the value on the right (with up to three likely payees under Payee once a category or amount is entered).
Scrolling puts the keypad away. Save stays at the bottom.

**Budget.** A chart of income and spending opens the page, spending red where it runs above income and the
plans ahead dotted, with the months as bars right under it. The day under the finger is said over the chart.
Income and Expenses under them, each against the month before, are the switch: the one that is on stands on a
fill, the chart brings it forward and the list has it by category. In the month that is running a
quiet line under them says what is safe to spend. Kept, with its share of the income, is the first row of the
list, in the style of its categories; what no limit covers is its last, Unplanned, which opens on a screen of its own
(with no limit at all the list has it all in place). Subcategories always stand under their category, each with its own limit. Amounts
have no cents here.

**Analytics** is for a glance, not for reading: no lists. The month is a ring of its categories with the
total in the middle, the categories as round buttons under it, twelve months as bars in the same colours,
and two tiles: what was kept, and the category that moved the most. A category picked in the ring or under
it takes over the middle, the bars and the tile.

**Net worth.** The total and its change over the period picked, on a chart a finger reads day by day, then
a tile for each group of accounts with its own small chart. A tile picked takes the chart over and lists
its accounts.

### Landing

`/` is the page for a reader with nothing on this device. Each scene has one idea in large type and
one picture of money, drawn in the app's own forms: streams as thick as their amounts, discs and
rows in the categories' colours. There are no screenshots.

- The header: the mark and name; the language and theme menus and GitHub.
- **The first window**: one sentence and the line under it, written on the app's cash flow
  (`landing-flow.tsx`), and the two actions below. The month's money comes in from the left edge as one
  stream and parts into its categories. The sentence's two lines and the line under it lie on a stream
  each, in the ink of `on-brand`. The streams run off the right edge after the words end, and on a phone
  below them. They are flat and solid, never cross, and go from lime through green and teal to indigo
  (`flow-1` to `flow-7`), the same in both themes. Their heights are parts of the sentence's own size,
  so they stay under the words at any width.
- **The month** (`landing-month.tsx`): a month of payments lies about a sentence. As the reader
  scrolls, the stage stays in the window and each payment goes to its category, until it is Overview's
  Spending, a ring and a list. The discs, rows and amounts are the app's; the shops and sums are
  invented, as the demo's are, and the totals are theirs added up.
- **What else it shows**: a plain title, a muted line and one picture each. They are ordinary sections
  of the page: none is pinned or as tall as the window.
  - _What you can still spend_ (`landing-afford.tsx`): a month day by day. The pay
    comes in on the 1st; spent, planned and a purchase the reader picks take their part of it from
    below, and the lime left above them is free. What there is no money for rises over it in
    `negative`.
  - _Who you pay the most_ (`landing-payees.tsx`): a year of payees, each a disc of its category with
    the area of its sum.
  - _A receipt, item by item_ (`landing-receipt.tsx`): the items run into their categories. Pressing
    one sends it to the other.
  - _Every month by category_ (`landing-june.tsx`): twelve months, each a pillar of its categories in
    the same order. One is open and names its parts; pressing another opens that one, and the others
    are dimmed.
  - _Payments still ahead_ (`landing-plans.tsx`): the month's days, with a disc on each that has a
    payment. The payments ahead are what the first picture calls planned.
  - _Every account over a year_ (`landing-worth.tsx`): a balance under a balance, as Net worth's
    Balance history draws them, each as tall as its own largest. Pointing at a day gives its figures
    and the net worth.
- Four short facts about the app itself (where the data is, offline, privacy, export), each with a
  disc; an invitation to the demo with the two actions; then a footer of one line, the mark and name
  on the left and a short note on the right.

Money over time is drawn as the app draws it: a straight line from day to day, never smoothed into a
curve and never regular. Pay lands on one card and leaves it in parts, some days have no spending, a
deposit mostly lies still. The year of balances is a ledger of such events (`landing-year.ts`), so the
accounts always agree. The figures are invented and every total is computed.

These pictures take the flow's colours, with a deep teal for money already spent and an ember for
what should stand out (`land-*`). No pink or violet among them: that gradient reads as another
company's. Anything that belongs to a category takes the category's colour.

The headline is 33 to 116px and the month's sentence 30 to 48px; every other title is the app's
`type-display` with a 16px muted line under it, and a figure beside a picture is `type-headline`. Space
alone separates the sections: no cards, frames, lines, tabs or shadows. Words name what is shown and say
what can be done with it: no slogans, rhetorical questions, jokes, eyebrows, reviews or pricing.

The flow runs in once as the page opens and brings the words with it. The month's motion belongs to
the scroll and has no time of its own (CSS scroll timelines, the `landing-*` rules in `styles.css`).
Without them, with less motion asked for or in a window too small for the whole chart, the month is
shown sorted. In the sections after it only an answer to the reader's own press moves: the streams and
pillars ease to their new size while the amounts change at once, and with less motion asked for so do
the shapes.

## Motion

The preset's own transitions, kept restrained: popovers, menus and tooltips fade and zoom in about
100ms, sheets slide in 200ms, and colour changes on hover and press take 100 to 150ms. Nothing
springs, glides or bounces, and a screen adds no animation of its own. Motion is there so a reader sees
where a layer came from, and nowhere else.

- Amounts never animate. Motion is for controls, not for money.
- The line on Projections glides to its new place when the span or an event changes, over 420ms (`useGlide`), so the change reads as one.
- Two places are the exceptions, with keyframes of their own in `styles.css`: in Year Wrapped a
  card's colour opens over the last one and its picture builds up piece by piece (`poster-*`), and the
  landing page's scenes move with the scroll (`landing-*`). Reduced motion shows both still.
- The animation utilities come from `tw-animate-css`, which shadcn's styles import.
- App shortcuts go through TanStack Hotkeys; a `useHotkey("Mod+K")` opens the command menu.

## Registries

Vetted for this stack (React 19, Tailwind 4, Base UI). Dry-run before adding.

| Registry            | Use                                                                             |
| ------------------- | ------------------------------------------------------------------------------- |
| shadcn/ui           | Shell, primitives, `sidebar`, `command`, `kbd`, `calendar`.                     |
| Dice UI (`@diceui`) | `data-table`, `data-grid`, `mask-input`, `action-bar`.                          |
| coss ui (`@coss`)   | Date-range and number-field particles only. Its base components overwrite ours. |
| ReUI (`@reui`)      | `date-selector` for month, quarter and year periods.                            |
| bklit (`@bklit`)    | Reference for Sankey and crosshair interaction.                                 |

Also from npm: `@number-flow/react` for animated amounts, `@tanstack/react-virtual` for long lists,
`frimousse` for the emoji picker. Avoid Tremor (stale), Kibo UI (Radix-only), and the `@tablecn`
namespace (not the well-known project).

## Do not

- Do not use gradients, glows, glass, or shadows on surfaces.
- Do not put a border and a fill on the same container.
- Do not box a section, rule a list or band a heading: the panel is the only box.
- Do not color an expense red.
- Do not mark amounts as approximate. A conversion at a known rate is exact.
- Do not add a control that does nothing.
