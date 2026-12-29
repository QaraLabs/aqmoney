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
  cap: 4px
  control: 6px
  float: 8px
  panel: 12px
  full: 999px
spacing:
  unit: 4px
  row: 48px
  row-compact: 40px
  chip: 24px
  chip-sm: 20px
  control: 40px
  rail: 72px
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
  comes back months later into another account in another currency. The Savings screen is the
  product's reason to exist and gets the most design attention.

## Logo

The mark is a tört qulaq, the four-petal "four ears" of Kazakh ornament: four rounded petals that
meet at their points. The top-left and bottom-right petals are gold `#E9B949`, the other two the
text colour. The mark itself has no letters. The named sidebar pairs it with AqMoney. Gold is the logo's one fixed colour and does not
change with the theme. Sources are in `design/logo/`.

- Seven quick taps on the name in the landing footer or the version in Settings → Account → About
  switch the displayed name between AqMoney and QaraAqsha. A pause over 800 ms starts the count
  again. Both targets keep their usual typography and show no hint. The choice stays in this
  browser and applies to the landing page, sidebar, version line and tab titles. QaraAqsha puts
  the gold petals on the opposite diagonal. A small copy of the mark appears beside the name in
  the footer and version line so the switch is visible even when the header is out of view.
- In the app the mark sits at the top of the sidebar with no tile behind it, 20px tall, level with the main zone's first line. It is a link home: the Overview with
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
   money taken out of savings, the one move worth a second look; it is also the Savings screen's
   own line. Expenses are plain ink, because spending is the normal case and
   should not shout.
4. **Charts answer on hover.** Every chart has a crosshair and a tooltip with the exact figures and
   their breakdown. A chart that cannot be read exactly is decoration.
5. **Roomy, not loose.** One comfortable density across the app: 15px text, 48px rows, 40px
   controls. Space and alignment separate things, never a line, a box or a band of colour.
6. **Keyboard first.** Every action has a shortcut, shown next to the action.

## Layout

A sidebar and a page share the viewport.

- **Sidebar.** At 1280px and up, navigation and account filters share one 272px column on the
  window's own ground, with no line around it or in it. The home mark and name, Search and sync sit
  beside the collapse control. Below are the screens in the reader's order, then Year Wrapped in season.
  A page link is 40px tall with a 20px icon and 15px text. The
  open page sits on `surface-raised` with a filled icon. Hover or keyboard focus reveals the shortcut.
  Below them accounts scroll independently, starting on the links' own edge. Settings stays at the foot.
  From 1024px to 1279px, and on pages without inline accounts, the sidebar holds the links alone.
  An Accounts shortcut after the first page opens the sheet or restores inline accounts.
  The menu order also sets the phone bar, command menu and digit shortcuts.
- **New.** The one primary button, at the end of the header of Overview, Transactions, Savings and
  Breakdown (`NewTransactionButton`, `N` anywhere). The icon rail has it as a plus, a phone as the floating button.
- **Icon rail.** At 640px to 1023px, or when collapsed on desktop, the same links have tooltips
  in a 72px column. Desktop uses 40px buttons above the scrollable account icons. Tablets have
  48px buttons and open accounts in a sheet.
- **Arranging pages.** Right-click (press and hold on a touch screen) the sidebar, the accounts panel
  or an empty part of Overview, Breakdown, the month's budget, Savings or Trends to choose what is
  there: a menu ticks each part on or off and stays open while you do, then "Change order…" and
  "Reset to default" (`components/layout-menu.tsx`). No page carries a button for it. On Overview
  the figures turn off one card at a time; on Trends the menu lists the open tab. A transaction or a
  category keeps the menu of its own, and a text field the browser's. In the sidebar, Overview
  and Settings always stay, and hiding an item there leaves the phone bar as it is. A
  page with everything off says so and offers the default. "Change order…" opens a dialog with
  arrows rather than dragging, so it works by touch and keyboard alike. Until a page is changed it
  keeps its designed layout; a changed Breakdown or Savings is one column
  (`components/page-blocks.tsx`). All of it is kept on the device and reaches a server only through
  settings sync (the Layout group): an AqMoney account, or ZenMoney with a server connected.
- **Accounts.** With "Keep accounts on every page" off, the list appears only on Overview and
  Transactions. The sidebar toggle, `⌘B` and the command menu fold the whole sidebar to its icon
  rail and back. The choice is remembered. Below 1280px accounts open in a sheet.
  The strip holds one 48px button per account with its 32px
  logo or glyph, in the panel's groups and order, a short rule between groups and no titles or
  totals; the selected account sits on the `selected` square, and Debts
  show a person glyph per person. A button does what its row does. Hover or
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
  balance, on a 48px sheet row. The desktop sidebar has the name alone, with no mark, on a 36px row, 44px
  on touch screens. Balance is a title-size figure aligned with the amounts on desktop and
  a headline figure on the sheet. Selecting an account shows it alone:
  it is the Account filter (Filter menu), stored in the URL as `accounts`, kept by every screen and
  named in the chips under the header. Selecting the only selected one again clears it. Filter can add
  more accounts, and the panel, its strip and the phone's sheet highlight every one. Balances and
  totals stay whole whatever is selected. A loan opens Transactions filtered to it over all time instead, as
  a person in Debts opens their rows: a loan moves a few
  times a month at most, so one month of another screen would be nearly empty.
  Savings and Settings have no account filter, so there every account opens its transactions.
  The panel is read at a glance, so its rows and group totals are whole units in muted ink, with
  cents only under 100; Balance, the strip's cards and the editor are exact. Until the reader opens
  them, only Accounts is unfolded.
  The balance itself is a button of its own: it opens a dialog that sets the account to what it
  actually holds, either with an adjustment (an income or expense for the difference, dated
  today, with a category) or without one (the opening balance takes the difference; loans and
  deposits have no such choice). A hidden or archived account's balance is not a button. When the
  account is shared, the dialog also has a General / Personal switch, saved at once. A pencil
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
  the total in its main currency, with the rate date in the tooltip when something was converted.
  The balance has a caret before it and unfolds a muted row per currency: the code in the glyph's
  slot, the currency's name, and its balance, which is set there. The row filters by every currency,
  a currency's row by that one alone. The strip's card lists the currencies under the total.
  In the sidebar and Accounts sheet, two or more deposits at the same bank share a row in Savings.
  Its name filters by all those deposits and its total in the main currency unfolds the individual
  deposit rows. Open and archived deposits have their own groups.
  Another
  member's personal account shows by name with "Personal account of …" under it, and opens
  nothing (`docs/internals/shared-access.md`). Settings → Members lists who shares the account, a
  row each with Main and You badges and, for the main user, reset-password and remove buttons.
- **Hiding balances.** Every group header has a compact eye toggle (28px) before its total,
  shown while the header is hovered or holds keyboard focus, always while the group is hidden and always on
  a touch screen; unseen it keeps its place, so nothing moves when it appears. It is remembered on
  the device per group, with a shortcut: `⇧A` Accounts, `⇧H` Savings, `⇧D`
  Debts, `⇧L` Loans and `⇧R` For repayments, named in its tooltip, the command menu and Settings. A hidden group's total and every balance in it, archived ones included,
  are replaced with dots in the panel, the strip's cards and the sheet, and wherever an account's
  balance is stated outright (the editor's "After this"); transaction amounts stay. Hiding
  Accounts also hides Balance. Savings goes further: hidden, every savings figure is dots
  everywhere in the app, including chart tooltips and both sides of a transfer in What changed.
  The change pill and net contributions turn neutral, since their colour says the sign. Savings
  omits the change percentage, account share and deposit rate while hidden. Its tooltip shows the shortcut.
  In a chart that sets groups side by side (net worth on Trends, balance history), a
  hidden group is not drawn: it is left out of the stack and of the axis's range, since its height
  or the scale it sets would give away what the dots hide, and its legend chip shows an eye-slash
  and cannot turn it on until the group is shown. Its tooltip line is dots, and so is any total
  that includes it (net worth). Balance history keeps a hidden group's card and rows, with dots
  for figures and empty plots, so the page does not move. The Savings screen is the exception: it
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
  plan's rises as a bottom sheet, at most 94% of it. On phones Accounts and the transaction's account picker also open
  from the bottom, with a scrollable list and a close button.
- **Phones (below 640px).** The sidebar becomes a bar along the bottom of the screen, in thumb reach,
  of five targets of equal width, each an icon over its name (`Button`, `bar`), so it fits a 320px
  screen: Overview, Accounts, Transactions and Savings until the reader reorders the menu, then the
  first three in their order with Accounts after the first; then More.
  More opens a sheet from the bottom with the other screens and Settings, 48px rows above
  the home indicator; it sits on `selected` with its icon filled while one of its pages is open,
  and that row is on `selected` inside it. The active item is on `selected`.
  The bar sits above the home indicator (`env(safe-area-inset-bottom)`, with `viewport-fit=cover`), and
  the page clears the notch and keeps an 8px gap above the bar; the shell is `100dvh`, so it
  survives the browser's collapsing toolbar. The mark, the command menu and sync stay off it: the
  screen title names the place, a phone has no keyboard to drive the menu, and sync is in
  Settings. Key caps are not shown in the phone layout or on a touch-first device. The demo note is one line: "Demo
  data" and "Leave".
- **New transaction on a phone.** One 48px primary button with a plus floats over the bottom
  right corner of the screen, 16px from the side and 12px above the bar, on every screen but
  Settings (with Categories and Payees) and the token. It opens the editor over the whole screen,
  so adding is one tap from anywhere and the bar keeps its five screens. It is a floating layer
  and takes the shadow (`Button`, `floating`). Over it a 36px button with the QR glyph
  (`floating-quiet`) opens the same editor with the receipt scanner in front; closing the scanner
  leaves the form. Both are there rather than a menu on the plus, which would cost every entry a
  tap. A page ends 108px lower under them, so the last card or row scrolls clear. Transactions does not repeat New in its own rows on a phone.
- **The phone page.** Each screen is a `Page` (`components/page.tsx`) that runs to the screen's
  sides on `surface`, and the content scrolls up to the bar. All text sits on the 16px inset's
  two edges: the title, every row of controls, every section. The order is the same on every screen:
  the demo note, the title row (one control tall, with a screen's own action at its end) with its
  controls under it, then the sections. Controls never sit beside the title on a phone (`PageHeaderControls`): they take
  full-width rows under it, so a header has the same shape in every language. A row's main
  control fills it: the period control, the search, a tab switch whose segments share the width. A row of
  switches that does not fit scrolls sideways instead of wrapping (`ScrollRow`): it starts on the
  edge, bleeds to the screen's or the card's edge so the next switch peeks in, fades over that
  bleed, snaps to a switch and draws no scrollbar. Chart legends scroll the same way inside their
  card, at every width.
  Three stats on one surface sit one per line, label left and figure right; four sit two to a
  row. Stat cards stack one per line. A screen
  starts at its top, and comes back where it was left.
- **The phone step of the scale.** One step tighter for text, roomier for the thumb, set in tokens, not per screen: a 16px
  gutter (40px from `sm`), rows 52px and compact rows 44px (`--spacing-row`), controls 36px and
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
- **The column.** The content is centred in its panel: 56rem for a list (Transactions, Categories, Payees), 70rem for a
  screen of figures and charts, the full width for the advanced table (`width` on `Page`). The gutter is 40px, 16px on a phone.
- **One edge.** The title, every control, every section title and every icon start on the column's left edge;
  every amount, action and chart end on its right. A row's hover, selection and focus fill hangs 12px outside both
  (`list-bleed`), so the text itself never moves in.
- **Thirds.** The column has three: figures and lists sit on them, a pair takes two and one
  (`beside` in `page-blocks.tsx`), and what is two wide splits in halves. Settings,
  Savings and a narrow Breakdown split in two instead. Below 56rem of panel they stack.
- **Space.** 48px between columns, 40px between sections, 16px from a section's title to its content.
- **Sections.** A section (`Card`) is a title and its content, with no surface of its own.
- **Lists.** Rows with no line between them. A day or group heading is muted, with its totals on the
  amounts' edge and space above it. Where there is room, a row's details start on a column of the page, not after
  the title.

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

- **Screens push.** The sidebar, the phone bar, More, the palette, Option and a digit, the logo:
  each move is an entry, and Back returns to the screen before.
- **A detail pushes when it opens.** An open transaction (`open`, new or a copy), the day picked
  on the Overview chart (`day`) and a transaction opened from its list, a Savings waterfall bar's sheet (`bucket`) or account (`open`), a category or payee
  open in its editor (`open` on Categories and Payees). Switching to
  another one replaces it, so Back closes the detail rather than stepping through each one.
  Closing it with its × or Esc steps back when the entry before is this screen without it (so
  Forward reopens it and nothing repeats); otherwise, as after opening a shared link, it replaces.
- **Overlays are entries too.** The accounts sheet, the More sheet, the command palette and a new
  transaction started off the Transactions screen (`N`, the palette, an empty state: the editor as
  a sheet over that screen) add an entry with the same URL: Back closes them before it leaves the screen, and Esc, × or a click
  outside step back. Going somewhere from one replaces it, so Back never reopens it. Menus,
  popovers and confirmation dialogs hold no history: Esc and a click outside close them, and Back
  leaves the screen with them.
- **Adjusting the view replaces.** Search text, the chart type and grouping, income or expenses,
  the span of days, the comparison, the display currency, the growth split: Back leaves the screen in one step.
- **The month and the filters push.** Back undoes "show me this account" or "go to
  October". Everything ticked in one opening of the filter menu is one entry, so Back undoes it
  together; taking off a chip is an entry of its own. Month steps less than 1.5 seconds apart (holding `←`, clicking through the year)
  make one entry, so paging through months never fills the history; a month picked after a
  pause is its own entry. Returning to the entry before (the month or the filter you came from)
  steps back instead of adding a copy.
- **Sessions replace.** Connecting or starting the demo replaces the form with the screen asked
  for, so Back does not return to it; a `redirect` only names a path in this app. Signing out or
  leaving the demo replaces the screen with the form, and Back to an app screen is sent to the
  form again by the session gate, so a signed-out app shows nothing.
- **Everything that goes somewhere is a link** (`Link`, a real `href`): ⌘-, Ctrl- or
  middle-click opens it in a new tab with the same state, and the context menu offers to copy it.
  Actions (Clear day, a filter chip's ×, the month stepper, the palette's commands, chart marks)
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
| `selected`           | The chosen row, segment or toggle.                   |
| `wash`               | Hover and the highlighted menu row (translucent).    |
| `outline`            | A chart's grid, a budget table's rows, menus.        |
| `outline-strong`     | Field and outline-button borders: one quiet step up. |
| `on-surface`         | Text, expense amounts, primary buttons.              |
| `on-surface-variant` | Secondary text and labels.                           |
| `on-surface-faint`   | Disabled text, placeholders, chart axes.             |
| `income`             | Income amounts and positive deltas.                  |
| `negative`           | Negative balances, overspend, destructive actions.   |
| `caution`            | The middle of a scale, between income and negative.  |
| `savings`            | Money taken out of savings; the Savings screen line. |
| `transfer`           | Moves between own accounts, into savings too.        |
| `brand`              | Logo gold: focus ring, text selection, checked.      |

Rules:

- The primary button is ink on black: `primary` fill, `on-primary` text. The logo gold is the one
  accent and never fills a button: it marks focus, text selection and a checked switch or box.
- A money color is used for text, a 2px line, or a fill at 12 to 16% opacity. Never as a solid
  panel background.
- Category colors come from the user's ZenMoney categories. Show them as a bare 24px icon in
  full color, in rows and in a ranked list, with no chip behind it. Do not color the row. A
  ZenMoney colour is RGB in the low 24 bits of an integer; the top byte is ignored, so a category
  colour is always opaque. A category without a colour takes its parent's, else one of eight
  palette colours (`--category-1` to `--category-8`, set for each theme) picked by the top-level
  category's id, so it keeps its colour everywhere. Nothing stands behind the icon, so a ZenMoney
  colour keeps its hue and has its lightness held to what reads on the theme: at least 0.7 in dark,
  at most 0.65 in light (`--category-l-min`, `--category-l-max`, OKLCH).
- The icon is ZenMoney's own for the category, artwork used with its permission,
  drawn in the category colour. An id ZenMoney's artwork lacks falls back to our
  reading of it as a Phosphor icon (`category-icon.ts`); a category without either takes its
  parent's, and else shows its initial. Transfers, savings moves and debts show their own icon in
  their money color.
- Charts with several series use `on-surface` at stepped opacity (80, 55, 35, 20%) before reaching
  for more hues. The series that the screen is about takes its money color.
- Fields (input, select, combobox, date picker, textarea) are a 1px `outline-strong` border on
  the surface with no fill, so no field is a border and a fill at once. Hover adds the wash; focus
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
small: 6px controls, 8px floating layers, and 12px only on the panel. The roomy feel
comes from size and spacing, not from roundness.

| Class           | Value | Use                                                          |
| --------------- | ----- | ------------------------------------------------------------ |
| `rounded-md`    | 4px   | Key caps, the checkbox.                                      |
| `rounded-lg`    | 6px   | Sidebar links, a title's hover fill.                         |
| `rounded-xl`    | 6px   | Rows, menu and select items.                                 |
| `rounded-2xl`   | 8px   | Popovers, menus, toasts.                                     |
| `rounded-4xl`   | 6px   | Buttons, fields, chips, badges, tabs, dialogs, rail buttons. |
| `rounded-panel` | 12px  | The screen's panel and a pane.                               |
| `rounded-full`  | 999px | The switch, bars, the category pills in the editor.          |

Fixed sizes: `h-row` 48px (24px icon slot, `size-chip`), `h-row-compact` 40px (20px slot,
`size-chip-sm`), controls `h-control` 40px and `h-control-sm` 36px small (36 and 32px on a phone,
the same token one step down), rail buttons 48px, `w-rail` 72px,
`w-sidebar` 272px, `w-panel` 340px for the accounts sheet, `w-pane` 420px, `w-sheet` 520px. Panels have no shadow; only floating layers (menus, popovers,
toasts, dialogs, the phone's New transaction button) take `shadow-2xl`, and in dark they also step up to `surface-high`.

One control height. Every control in a page header or a toolbar is exactly one `h-control` tall:
buttons (New), the search field, segmented controls, selects, a menu's trigger, the period
control and filter chips. The border is drawn inside that height (a filled button's fill covers its
transparent border too), and nothing inside a control, an icon, a key cap or a chevron, makes it
taller. They share the 6px radius and 16px side padding (12px beside a leading or trailing icon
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
and 10:1 on dark. The category palette's icons measure 3 or more on the panel in both themes. `outline-strong` as a field border is a quiet step above `outline`: about 1.6:1 on white and
1.6 to 1.8 on the dark surfaces. That is below 3:1 on purpose; a brighter border read as out of
place on the black ledger, and the field's label, placeholder and focus outline carry it.

## Typography

Inter for everything, from Fontsource; it draws the tenge sign and Cyrillic with the Kazakh
letters, so amounts set in one face. The system monospace face is only for identifiers. Cyrillic
and the tenge sign must render; verify both when changing fonts.

| Style      | Size / line, weight                   | Use                                          |
| ---------- | ------------------------------------- | -------------------------------------------- |
| `poster`   | 36 to 88 / 1.05, 600, −4%             | Year Wrapped only: a card's one figure.      |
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
Phosphor, small radius, subtle menu accent), with this file's colours in place of the preset's
amber theme. Every control is a shadcn primitive: button, toggle, toggle group, badge, kbd, input,
input group, textarea, field, label, select, combobox, checkbox, switch, calendar, tabs, card,
collapsible, scroll area, separator, table, alert, empty, skeleton, spinner, toast, dialog, alert
dialog, sheet, popover, tooltip, dropdown menu, context menu and command. An input's `cell` variant
is a field that reads as a figure in a table: no outline at rest, right-aligned tabular numerals. Primitives live in
`apps/web/src/components/ui`; the product components below live in `apps/web/src/components` as
compound slots. `/ui-kit` renders all of them; it is a technical page, public by URL and
not linked from the app. shadcn's sidebar is not used: the sidebar is narrower and simpler than what
it provides.

Icons are Phosphor at regular weight, 18px in controls and 20px in the sidebar and 24px in the tablet rail; for
the active sidebar item they are filled. Category and movement icons are outlined, as ZenMoney's artwork is. Key caps are shadcn `Kbd` at its stock small size
(20px, 12px text, small corners), one per key, through `ShortcutKeys` and `useShortcutCaps`,
which ask TanStack Hotkeys how the platform writes a key: ⌥ ⌘ ⇧ ↵ on a Mac, Alt, Ctrl, Shift and
Enter elsewhere. A cap is a tint of the ink it sits on, never a fill of its own: 8% ink with 80%
ink text on the page, cards and menus (6.4:1 or more), the button's own colour at 12% inside a
button, and in the tooltip 15% of the page colour over the tooltip's ink (11:1 or more). The
tooltip itself is inverted ink, the label in the page colour (16.8:1 dark, 17.1:1 light).

- **Section.** `Card`: a title, an optional action at the end of its row, and the content 16px under
  it. No surface, border or padding of its own; the panel is the only box.
- **Row.** 48px, a 24px icon, title, muted detail (payee, account), amount on the right.
  In a transaction list 42rem and wider the detail has its own column. Elsewhere it sits below the title.
  A receipt is a small icon after the title.
  `density="compact"` is 40px with a 20px icon, for ranked lists. Hover, and a row
  that a linked chart points at (`highlighted`), is the wash; selection is the `selected` fill.
  Used for transactions, accounts, movements and ranked lists.
- **Bar.** A limit's bar is 6px, the month's 8px, round at its ends, on a `surface-raised` track.
- **Stat.** Label in muted body, value in `headline`, optional delta. Stats that describe one
  thing (a deposit, a period) share one surface, separated by spacing; a screen's own headline
  figures (the Overview's month) stand in a row 48px apart, and each one whole opens what the figure is made
  of (`StatAction`): a screen, with a caret right, or the sum in a popover, with a caret down, the caret shown on hover. The
  smaller figures a value breaks into are `StatFacts`: one per line, name left and figure right.
- **Delta pill.** `+6,7%` on a 12% tint of its money color.
- **Segmented control.** View switches, theme and language.
  `SegmentedControl`, on the outline ToggleGroup with no spacing: segments on one `surface-raised`
  track with no border, the chosen one on `selected`.
- **Switches above the content.** Prefer a separate page to a tab switch, and a compact menu to a
  second row of switches. Two views that answer different questions are two pages in the sidebar,
  not tabs. Choices that change how the content is drawn rather than which figures it shows (a
  chart type, a grouping) share one `DropdownMenu` of radio groups whose trigger names the
  current choice ("Donut · Categories"). A screen has at most one row of switches above its first
  card on desktop, and two compact rows on a phone; the period control and the switch beside the
  title count as that row.
- **Corner menus.** The sign-in screen puts language and theme in its top-right corner, each a
  compact quiet select (`variant="quiet"`, no border, muted ink until
  hovered or open) showing its icon and the current choice. Settings keeps the segmented controls.
- **Chip filter.** Removable chips on `surface-raised`; each maps to a value of a URL search param.
  A chip for one value of a field is a two-part pill, as GitLab's filter tokens are: the field's name
  in muted ink on a darker segment that fills the pill's start (`foreground` at 8%), then the value
  and the remove button ("Category | Food › Groceries ×"). A value left out says so in the field's
  segment ("Except category | Rent ×"). A switch's chip ("Refunds only") has no field segment.
  Alone beside a screen's controls a chip is one control tall; in the filters row (`size="sm"`,
  32px) it is a step shorter. On every screen with a Filter the chips take a row of their own
  under the header, or on Transactions under the search, only while a filter is on; the row wraps.
  Pressing a chip opens the filter menu on its field, × takes the value off and moves the focus to
  the next chip, and Clear all follows once there are two.
- **Transaction search.** Free text: every word must appear in the payee, comment, category (or
  its parent) or an account name, and a number may instead be the start of an amount, so words and
  an amount combine ("taxi 1500"). The text is the `q` param. It holds words only: narrowing by a
  field is Filter's, whose own search finds an account, a category or a payee by name. On
  Transactions it is an icon at the header's end that widens into the field when it is pressed or
  holds text, then Filter, then New. Each day's heading carries its own totals, muted like the
  day (income keeps its +, not its green), and a list cut to a period opens with what it spent,
  earned and kept, counted as the Overview counts its month.
  `/` focuses it; Esc clears the text, then leaves the field. Deleted rows stay a hidden filter,
  never a chip. Right-clicking a transaction
  row in any list (Transactions, Overview, Breakdown's largest, a Savings sheet) opens its menu:
  Duplicate, then Transactions narrowed to its payee, its category and each of its accounts, each
  of which replaces the filters and the search and keeps the period, then Delete, which ends in a
  toast with Undo and asks nothing first.
- **Filter menu.** Filter, a quiet icon with its name and key (`F`) in the tooltip, is the
  one way to narrow a screen, the same on Transactions, Overview, Breakdown and Trends: at the
  header's end, after the search on Transactions. While filters
  are on, their count stands where the funnel was, so the button keeps its width. It opens a panel
  anchored under it, never a dialog. The panel starts with a field typed into, "Filter
  by…", over the fields the screen offers, each with its icon, how many values it has applied and a
  caret. Transactions offers Account, Category, Payee and Type, then under a divider "Accounts in
  balance", "Uncategorised", "Refunds" and "Has a receipt", ticked in the menu itself; a report
  offers Account and Category. Typing also finds values of every field under their field's name, so
  "cash" ticks the Cash account without opening Account.
  Hovering or opening a field on desktop shows a searchable submenu alongside the fields.
  On phones, values replace the fields in the sheet, with a back button and the field's name
  above them. Backspace in an empty search goes back too. Value rows start with a checkbox. Ticking a row applies at once and the menu stays open, so several are picked in
  one visit and there is no Done and no Apply. Account and Category have an All except switch to exclude the ticked values. An account row shows its logo or glyph
  and a category row its icon in the category's colour. Subcategories sit under their category, their
  checkboxes in the same column and their icons under its name; ticking a category ticks its
  subcategories, and a category with only some of them ticked shows a dash, as does an account in
  several currencies with only some picked. Its chip then names the currency. Show archived reveals
  archived values, marked Archived; a value already applied stays listed and can be unticked. Payees
  list the first 50 until text narrows them. Clear filters is at the panel's foot while any filter is
  on: it keeps the period and the search. Esc closes the panel and returns to the button. On a phone
  the same panel is a sheet from the bottom, its search unfocused so the keyboard stays down.
  Each filter is its own search param (`types`, `accounts`, `categories`, `excludeAccounts`,
  `excludeCategories`, `payees`, `uncategorised`, `refunds`, `receipts`, `inBalance`; accounts and
  categories by id, so a rename keeps a link), and the menu keeps no state: the chips, the accounts
  panel, a link and the menu always agree, and nothing the URL does not show changes a figure.
  Values of one filter are alternatives; different filters and the search must all hold. A category
  takes its subcategories, and an account matches either side of a transfer. An exclusion wins over
  an inclusion, so "Food except Groceries" works, and adding one drops an inclusion it would empty.
  An id the ledger does not have shows a removable "Unavailable" chip and an empty screen, never
  every account. The accounts go along between screens; the other filters belong to the screen they
  were set on, and a link from a filtered report into Transactions carries them. What is about the
  whole balance (the safe-to-spend estimate, net worth, the forecast, loans) is left out of a
  filtered screen. Accounts and categories once left out on the device by the old Scope dialog are
  offered as filters once, and forgotten either way.
- **Deleted transactions.** ZenMoney keeps a deleted transaction, so it can come back. They are a
  hidden filter, with no button, switch or chip: `deleted=true` on Transactions adds deleted rows to
  the list, with any search, filters and period, so a list with them stays a link. No other list
  shows them. A deleted row is listed in its day, faded, its second line starting "Deleted"
  and its amounts struck through; no total counts it, a day's heading or any report.
  Opening one shows that it is deleted and Restore, in place of the editor; its right-click
  menu starts with Restore, and a selection holding deleted rows offers Restore alone. Restore
  saves the row back as any other save. Deleting from the editor ends in a toast with Undo.
- **History only.** The list is what was recorded: no figures over it and no planned rows. What a
  filtered list adds up to is Breakdown's, and planned operations are in Plans, under Schedule. A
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
  width, a 40px row per transaction with a 20px icon and no rules, under the same day headings: Category,
  Account, Payee, Comment and Amount, each column dragged by its heading to move it and by its
  edge to resize it (or, focused, with the arrow keys). Columns, an icon at the header's end,
  turns columns on and off, moves them and resets them. The columns give way to their minimum
  widths before the table scrolls sideways, so the amounts stay in view.
- **Period control.** The time a screen covers is one control (`PeriodStepper`). On Overview,
  Transactions and Breakdown it is the screen's title: "December 2026" at title size, then the step
  back and the step on; the screen's own name stays for a screen reader, and the sidebar shows it. All
  time has nowhere to step and stands alone. On Plans, Savings and Trends, whose name is the title, it is quiet, with no border, at
  the end of the page header, after Filter, the steps at its ends and the period's name between them.
  `←` and `→` make the same steps on every screen, and the name opens the period's picker. It
  names a month (Overview, Breakdown, Plans), a quarter (Breakdown), a year (Breakdown, Plans' year table) or a span of days
  (Savings, Trends, Transactions). Nothing but the search, Filter, the period and New sits at the header's end: what a screen is about
  (Expenses or Income, Budget or Schedule) follows the title, and what changes one card (a chart
  type, the currency a total is shown in) sits in that card.

  The period follows the reader between screens, by the sidebar, a screen's shortcut and the command
  menu alike: the month between Overview, Breakdown and Plans, with what it is compared with, and
  the span between Savings and Trends. Transactions keeps its own, all time unless narrowed.

- **Month picker.** The month in the period control: previous and next month on its
  ends, the month's name between them. The name opens a picker: a year stepper over a grid of the
  twelve months, the current month ringed, the chosen one filled, "This month" at the foot; every
  month from the first one with a transaction can be picked, with data or without, and arrows
  move through the grid. Before that first month there is nothing to show, so the step back, the
  months before it and `←` are disabled there. It writes the same `month` search param as the
  arrows and `←` `→`. On Plans the picker opens with a Month | Year switch: Year shows the year's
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
- **Period picker.** The span Savings, Trends and Transactions cover, in the period control,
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
  The URL says `period=1y` or `from=2026-01-01&to=2026-06-30`, both days included. Savings and
  Trends offer the same presets (past month, 3 months, year to date, past 12 months, last year,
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
    since the kind over it says which way the money goes, with the currency's code beside it. It accepts math (`1200+350*2`) and shows `= 1 900 ₸` under it while
    the text is a sum. The code is the account's currency. The account is the first
    row under the amount, since it decides that. Changing it to an account in another currency asks
    about the amount already typed ("This account is in USD. Is 500 $ right?" with Keep it) and
    Save waits for an answer, which typing another amount or going back gives too.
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
  - A purchase in another currency is said where its amount is: on an expense or income the code is
    a button with a small caret that opens the list of currencies, the account's first. The amount
    is then in the one picked, the focus returns to it, and a "Charged" row under the account
    (suggested from the rate) takes what the account paid. A debt's and a transfer's code is plain
    text. There is no Details or other fold: what is rare is small, or last.
  - Then "Category" heads up to three pills (the `chip` toggle, fully round), each a category's ZenMoney icon and its name, and All.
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
    end), the payee with the likeliest at its end, the comment, then the rest. A transfer leads
    with its amount too, with a button that swaps its accounts at the start of the line.
  - Then a stack of filled rows (the `filled` variant of select, input group and the date
    picker: the raised fill, no border, no label over it, the label kept for screen readers), each
    with a leading mark, as the account is (its logo and name, the balance after the edit muted at the
    end, dots when its group is hidden): the date (the time the row was made muted at the end; inside the field's end a small
    quiet Yesterday button (muted ink, no border) that sets it in one press and is gone once yesterday is the date),
    the payee or the person (on an expense or income a QR button at the field's end scans a receipt,
    gone once there is one), the comment, the receipt itself, then Repeats on a new one, always last.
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
  scanned before, the suggestion at the payee's end is the seller the receipt names, never a guess
  from history.
- **Merge.** The opposite of split: ticked transactions become one. A checkbox takes a row's
  icon's place on hover or keyboard focus and stays on a ticked row; the others keep their icon (`X` ticks the current
  row, `Esc` clears). Shift with a click on a row or its box, or `⇧X`, ticks every row from
  the one last clicked, as a file list does; ⌘ or Ctrl and a click still open a new tab. A ticked
  row is on `selected`. While rows are ticked, the header turns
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
  menu; `⌥1` Overview, `⌥2` Transactions, `⌥3` Plan, `⌥4` Savings, `⌥5` Breakdown,
  `⌥6` Trends (Alt and the digit on Windows and Linux), in the sidebar's order and named in each item of it, the menu and
  Settings; `N` new transaction, `/` search, `F` the filter menu, `J` `K` move through a list and `Enter` opens, `X` ticks a row and `⇧X` a range, `←`
  `→` previous and next month (unless a focused control such as a chart moves with them), `T` switches between expenses and income on Breakdown and the budget, `⇧A` `⇧H` `⇧D` `⇧L` `⇧R` hide cards and accounts, savings, debts,
  loans or reserves, `⌘B` accounts panel, `⌥0` Settings, `⇧S` sync now, `⇧N` scan a receipt, `⌘↵` save, `Esc` close.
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
  inside its Card: skeleton rows the size of the real ones, an Empty with a way forward, an Alert
  with a retry.

## Charts

TanStack Charts. Load its Intent skills before building one.

- Prefer classic chart types that people already know how to read: bars for amounts per period,
  diverging bars for income against expenses, a line for a running total. Reach for an area only
  when the filled region itself means something, as in the savings growth chart.
- Lines are 2px. Areas fill at 12 to 16% of the line color, flat, no gradient.
- Axes: no axis lines, horizontal grid in `outline`, labels in `on-surface-faint` at 12px.
- Hover: a vertical crosshair in `on-surface-variant`, a dot on each series, and a tooltip on
  `surface-raised` with every figure at label size: the total first, a rule, then what it is made
  of and the rates a converted value used. Savings leads with the total, contributions and growth,
  then the accounts. A result the rows add up to (kept, the exchange gap) closes them instead. The tooltip body is `ChartTooltip` (`components/charts`), which owns its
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
- Sankey for cash flow: income sources on the left, spending groups and savings on the right.
  Links take the color of their destination at 30% and highlight their whole path on hover.
- Category breakdowns show a donut and a ranked list, never behind a toggle: side by side when
  the block is wide enough for the list's names and figures, the list under the donut when it is
  not. The donut's inner ring is categories. The outer ring is drawn only over a category whose
  month is split across subcategories: one arc per subcategory inside the category's angle, then
  one for what was recorded on the category itself, in stepped tints of the category's colour
  (75% down to 35% into the surface), never the subcategories' own colours. A category whose
  month is on no subcategory splits by payee instead when two or more paid or were paid (salary
  from two employers), the same way, with each payee's initial for a chip and "No payee" last; a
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
- Breakdown adds three alternative chart types for the same breakdown, each 300px tall, the donut
  included, so switching between them changes no height: Trend (bars stacked by
  category across months, with an average line), Tiles (treemap, a split category's tile a faint frame of
  its colour holding its subcategories' tiles in the donut's tints) and Bubbles (circles whose area is the amount,
  packed into a wide cluster; a split category is a faint circle of its colour holding its
  subcategories' circles in the same tints). Tiles and Bubbles fill at 42% of the line's colour
  and lift the hovered one; they stay linked to the ranked list as the donut is. A long list
  folds after seven lines into "N more". There the block keeps one size: side by side, the list
  has a column of at most 28rem and every chart the rest, so switching the chart moves nothing and
  each gets the same room (the donut and its readout centred in it), and from `sm` the list is a box of eight lines, the
  most it shows folded, centred beside the chart when shorter; an opened category scrolls inside
  that box, its subcategories scrolled into view, instead of growing the card. On a phone the list
  is as long as its lines.

## Screens

| Screen       | Question it answers                                                 |
| ------------ | ------------------------------------------------------------------- |
| Overview     | How is this month going?                                            |
| Transactions | What happened, and is it recorded right?                            |
| Savings      | How much have I saved, where did it come from, and where did it go? |
| Breakdown    | Where did the money go this period, by category or payee?           |
| Trends       | How are my net worth, income and expenses moving over months?       |
| Year Wrapped | What was this year like?                                            |
| Plans        | Am I within this month's plan?                                      |
| Account      | What happened on this account?                                      |
| Categories   | Which categories do I sort by, and how do they look?                |
| Payees       | Which payees does ZenMoney know, and which are duplicates?          |

### Overview

One figure per question, then the line that led there. Top to bottom: what came in, what went out
and where that leaves the money; the month's spending; its transactions beside what is planned
next. Every category's detail is Breakdown's, and longer history is Trends'.

**Figures.** Three in a row (`StatCards`), one per line on a phone with the figure on the label's
line. Each opens what it is made of, with a caret on hover saying which way:
Income and Expenses open Breakdown on the same month, filters and comparison (a caret right); the
third opens its arithmetic in a popover (a caret down). A line in words under a figure appears only
with a comparison ("−86% vs November").

Income and Expenses count the way Breakdown and Trends do: a refund lowers its category's expenses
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
plans in the schedule), then the total on the month's last day. The spending tooltip shows
the same figure from today on. It is a balance, not Plans' Safe to spend. A
transfer between two accounts in the balance changes nothing; one to or from an account outside it
(a deposit, a loan) is a planned transfer. The figure is plain ink, red when negative, and dots
while Accounts is hidden. Plans shows the same figure over its trajectory.

Any other month, and any filtered one, reads **Net**, as a projection is about the whole balance:
income minus expenses minus loans, plain ink with its sign, red when negative. The popover leaves income and expenses on their cards and shows loan payments, the net and where it sits, "Saved", what reached savings accounts less what left them, and
"On accounts", the rest. Moving money between a card and a deposit changes those two and never the
net, and exchange-rate change is in neither. "Loans" is what reached loan accounts less what left
them, a payment not being an expense though the money is gone; a month that borrowed more than it
repaid reads "Borrowed". It shows once the ledger has had a loan, whatever the month.

**Spending.** From 56rem, Spending (two thirds) and Spending by day (one) share a row while they
are neighbours. Spending is the ring with its readout beside the list, half and half. With Spending
by day off and the page 64rem wide or more, the ring takes a third and the list the other two in two
columns, so a name never stands far from its amount. Under 38rem the list goes below the ring. The
ring grows to 200px. The list shows whole, eight lines at most, and an opened category makes it
longer. Narrow lists put percentages under amounts. The title opens Breakdown for the same
month, filters and comparison. In the card menu, "Include repayments" adds one neutral slice and row for
transfers into loans and cards with a credit limit. Its total and shares include those payments.
The checkbox starts off. Overview, Breakdown and Settings → Layout share the choice, saved on
this device and synced with Layout. The month's expense figure and its comparison include
repayments when the checkbox is on. Daily spending counts expenses alone.

**Spending by day.** Off until the reader turns it on in the page's menu. One line, the running total of expenses, over a dashed one for the comparison once the
reader picks a base. The period legend sits above the plot. Category toggles sit below the plot. The line stops at today, its end a filled
dot over a "Today" tick, and goes on dotted through the plans still ahead and the part of each
entered budget that spending and known payments have yet to cover, spread over the days left.
Budgets cover the whole ledger, so a filtered forecast counts plans alone. A transaction linked to a
plan counts once, and an overdue plan counts today.

Category chips draw additional lines without filtering the totals. The URL stores them in `series`.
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
title naming it over a line of what the whole day spent, earned and the net of the two. There is no
search here: "All transactions" opens the same month and filters on Transactions, which has one. A
row opens its transaction in the editor as a sheet over the Overview (`open`, a detail in history).
The box has a fixed height, so picking a day moves nothing under it. From `sm` it is seven 56px rows
and scrolls inside the card, virtualised, an edge with more beyond it fading; one row is in the tab
order and the arrow keys move through the rest. On a phone it is six rows that do not scroll, with
"All transactions · N" under them.

**Coming up.** Beside it, a third to its two, in the month running now; below it where the main
zone is narrower than 56rem: at most seven plans, up to three missed ones first, then the soonest. The date opens a row's
second line, in the caution colour when missed. A row opens its day in the schedule, where it is
saved, skipped or changed, and "Schedule" opens all of it, with the same filters. The card is left
out of other months.

### Breakdown

One month, quarter or year of expenses or income, by category or payee, as a donut, trend, tiles
or bubbles, with a strip of the periods around it, the change against what it is compared with
(Compare with), what grew and fell, and the largest
transactions. Its URL is `/analytics`, so old links keep working; `?tab=trends`, from when
Breakdown and Trends were tabs of one Analytics page, opens Trends with its range.

The page header holds what changes the whole page: Expenses | Income (`\` flips it, named in
the other side's tooltip) right after the title, as it says what the page is about, and the title
is the period itself, as on Overview; on a phone the switch takes the row under the title,
full width. For expenses, Filter includes "Optional only". The choice narrows the whole
page to optional categories (`optional` in the URL) and appears as a removable chip.
The View
menu (the chart: donut, by month, tiles or bubbles; the grouping: categories or payees, both in
the URL as `chart` and `by`) sits at the end of the chart card's
title row ("Expenses by category"), right-aligned, the same for every chart type; on a phone it is
its icon and chevron, the title naming the grouping.

For expenses, the same menu offers "Include repayments". When on, both groupings keep credit
repayments on a line of their own. The total, period strip, comparison, trend and largest
transactions all include them. Income and optional expenses ignore the switch and hide it.

Four cards, placed by the page's own width (the accounts panel takes a share of the window):

- On top, full width, the month's total with its change pill and the base's figure ("421 300 ₸ in November 2026", "… on average in Sep – Nov"),
  and the twelve-month strip filling the rest of the card as its context. On a phone the strip
  goes under the total.
- From 64rem: the chart card (two thirds) beside Largest, one row of equal height that the chart card sets;
  Largest scrolls inside it. Under them, full width, "What changed vs November", naming the base, while the period is compared with one.
- From 56rem: the chart card full width, so the chart keeps its list beside it rather than
  stacking into a tall card; What changed and Largest share the row under it in halves, Largest as tall as
  What changed and scrolling inside.
- Narrower: one column, the total, the chart, What changed, then Largest (seven rows that scroll;
  on a phone the first six, not scrolling, and "All transactions · N").

The chart card's height is the same for every chart type, side and month. What changed lists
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

### Trends

Three tabs after the title (`tab`): Summary has net worth and income and expenses, By account the
balance history, Forecast what lies ahead (the forecast and the loans). Forecast starts from today,
so it has no period, and Filter is on Summary alone, the one tab it changes. While a filter is on the
tabs go, as only Summary's income and expenses can be filtered.

Net worth by month stacked by account group, income and expenses as diverging monthly bars
(income up, expenses down) with a line for the amount kept, and balance history: one card per
account group as the accounts panel groups them (cards and accounts, savings, loans and
reserves), each with its overall row, then a row per account, largest first, each account row
starting with its glyph or bank logo as in the accounts panel. An account that held
nothing all period is left out. Show archived under a card reveals its archived accounts, each
marked Archived. The overall row includes their historical balances with the control folded. An
archived account counts up to the day of its last transaction and as zero after it, here and in
net worth, so today's figures match the accounts panel. Savings
rows are in the savings colour, loans in the negative one. Only the overall row has a line;
an account row is a filled area alone, in the same tint. Each card has its own crosshair:
hovering a row moves it across that card's rows only, and they read out that day. The period
picker (year to date, past 12 months, last year, past 3 years, all time, or days picked) is at the
end of the title row after Filter, and on a phone the row under the title. Filtered by account or
category, the page keeps income and expenses alone and says in a line that net worth, the forecast
and loans cover everything. The charts
draw the calendar months the period touches and count only its days; the change in net worth runs
from the evening before its first day. Beside net worth, runway: how many months the money in reach
would last with no income, in months with one decimal under a year and whole months from a year on.
Money in reach is the panel's Balance plus open savings outside it, at the current rate; it is divided
by the average month's expenses over the last 12 complete months (no transfers, savings moves or
debts), whatever the period. Its tooltip gives both inputs and the months averaged. It is left out
until a whole month has been recorded, and is dots while cards and accounts or savings are hidden.

Forecast starts with today's balance and open savings, with loans shown separately. Each monthly
point includes outstanding plans through that day, including missed payments at the first step.
Saved dates and amounts take precedence over a recurring rule. Skipped and recorded payments stay
out. A transfer within balance and savings leaves their total unchanged. A loan repayment reduces
the debt and what is available to spend, stopping when the loan is paid off.

When a loan's balance includes the interest still to come, show what paying it off early on each
date would take instead, and say so under the figures.

For other income and expenses, use the same complete months as runway. Leave out transactions
linked to plans and matching regular payments from before they were linked. Leave out past income
in a category the plans fill in two or more months, so an earlier salary is not added to the
planned one. With no complete month,
show plans alone. Give the averaging period under the figures. The monthly change is the average
change in balance and savings over the chosen horizon, including repayments.

Show the balance just before and on each planned regular income date. Check today, each payday
and each monthly point for loan payoff. Mark the first of these dates that leaves enough for every
day until the next regular income, or through the forecast if none is scheduled. Spread the other
cash flow evenly over each forecast month and leave out instalments after payoff. Give the lowest
remaining balance and the last day checked, even when it falls beyond the chart.

### Year Wrapped

The year as a short run of full-screen cards, one finding each, over the app (`/wrapped`, `year` in
the URL, this year without it). It is for the pleasure of looking back; the exact reports are
Breakdown's and Trends'. "2026 Wrapped" appears after the page links in the sidebar, on the icon rail and in More on a phone
from 21 December through 14 January in the reader's local calendar. It opens the year that just
ended in January. The address works year-round.

- **The cards**, in order: the cover with the year; what was kept (or overspent) with what was earned and spent; the biggest
  category and its share; the favourite place, which is the one gone to most and not the one paid
  most, or rent would win every year; the largest purchase; the month spent most in and the quietest;
  the weekday with the most purchases and the longest run of days without one; how net worth and
  savings moved; then all the main figures together. A card with nothing to say is left out: fewer
  than three visits make no favourite, fewer than twenty purchases no habit, and months are ranked
  only when three whole ones have spending.
- **A card** is a line in `headline`, one figure or name in `poster`, and at most three facts under
  it, exact. The story sits on a rounded surface. The poster figure is in whole units, since it is read at a glance. A category's
  card is tinted with its own colour at 12%, and one where money was kept or lost with green or red;
  the other cards are plain. Each card rises into place once, and not at all under reduced motion.
- **The pictures.** Every card but the last has one, drawn from its own data and in the petal of the mark wherever
  it counts things, so four petals make the tört qulaq: the mark repeated on the cover; a hundred
  petals for the income, the kept ones green (overspent, a hundred for the spending, what no income
  covered red); a petal for every visit; the categories as circles, the biggest in its full colour;
  the largest purchase as a torn receipt; the twelve months as columns, the busiest solid and the
  quietest an outline; every day of the year as a square, the favourite weekday in ink and the quiet
  run ringed in gold; net worth as a line across the foot of the screen. The picture sits beside the
  words from `lg` and under them below it, and says nothing they do not, so screen readers skip it.
  Its pieces come in one after another within a second.
- **Moving.** Previous and next buttons sit below the story around a card counter. A tap on the
  first third of the story goes back and on the rest goes on, as do a swipe and `←` `→`. The
  progress bar uses gold for the current card. The year steps above it, down to the ledger's first.
  Esc, × and Back leave to the screen it was opened from. The app's other shortcuts are off while
  it is open.
- **Comparisons** are with the year before, a running year with the same days of it, and only when
  that year was recorded from its start: against half a year everything would seem to have doubled.
- **Hidden groups** stay hidden: net worth is dots when any group in it is hidden, and then the
  words do not say which way it went and its line is not drawn.
- **Save as image** draws the last card as a PNG in the browser, in the theme on screen, and nothing
  is uploaded. Hide amounts turns its figures into dots, on the card and in the picture alike.

### Savings

Savings starts with accounts marked as savings and deposits. The reader can edit the set.
Accounts set aside for repayments stay out even if a previous selection included them.
Everything is shown in one display currency with daily historical rates.

1. **Headline.** Total savings and its change over the period as a delta pill. The currency the
   totals are shown in is a small select beside the headline's label, as it is the unit of what
   the card shows; the period (year to date when the URL names none) is the header's period
   control.
2. **Growth chart.** The value line in `savings` over a dashed net-contributions line. The gap
   between them is growth that the user did not deposit: interest and exchange-rate change. Hover
   shows the date, the total, each open account, and contributions to date. A switch at the end of
   the legend’s row stacks the area by account or by currency. Show archived reveals archived
   account entries in the legend, stack and tooltips where accounts are broken out. The total
   value and contributions still cover the whole savings set.
3. **What changed.** A waterfall from opening to closing balance: contributions, withdrawals,
   interest, direct expenses, archived accounts, exchange-rate change. Contributions are transfer
   blue, as every move into savings is. Each bar opens a sheet with its total. A bar
   made of transactions lists them by month, newest first, each month with its subtotal.
   Archived accounts is the balance an archived account still showed after its last transaction:
   it counts until that day and as zero after, as on the accounts panel. Its sheet lists those
   accounts with the day of their last transaction. If the adjustment is nonzero, Show archived
   reveals its bar and row. The opening balance, closing balance and other bars’ endpoints include
   the adjustment with the control folded.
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
   approximate. The rows add up to the bar exactly.
   A transaction row here or in Movements opens it in Transactions, on its month, with the
   filters narrowed to the list it came from: the type, the categories when every row has one,
   and the savings accounts involved (Income, Interest, Deposit).
4. **Movements.** Every transfer into or out of the savings set, newest first, with both sides of
   a cross-currency transfer and the value in the display currency. A contribution is blue, a
   withdrawal gold, chip and amount alike, as in Transactions. A contribution naming the
   income it came from, a withdrawal naming the expenses it paid for, and repayment chains need
   an attribution ZenMoney does not record; they are designed but not built.
5. **Accounts.** Right under the growth chart, over What changed, with Movements beside the two. One
   row per savings account, the largest by value first: its name and its balance in its own
   currency, nothing else. A row opens the rest in a sheet (`open` in the URL): the balance, what it
   is worth in the display currency with the rate's date (left out when the two are the same
   currency), its value over the period as one line, and what changed it, counted as What changed
   counts but for this account alone, so the parts add up to its change. Then its share of the
   total, its interest rate, and a link to its transactions. Archived accounts are hidden behind a
   "Show archived" / "Hide archived" button under the list; shown, each is marked Archived.

### Plans

One page, `/plan`, in two parts: Budget | Schedule follows the title, and Schedule counts the
missed operations in the caution colour whichever part shows. Option and 3 opens it, and on a phone
it is in More. Both parts have Filter in the header; the budget has the period control at its end,
the schedule New plan. Budgets and planned operations are ZenMoney's own, so its apps show the same.

**Schedule** (`view=schedule`) is every planned operation in one agenda. The missed ones, whose day
went by with nothing recorded or skipped, stand together on top, latest first, five of them until
Show all; then the days to come, soonest first, each heading with how far off it is (for two weeks)
and what it plans to spend and earn. A row is a transaction row drawn as planned: the category's
icon in muted ink, and a missed one has the day it
was due under its amount in the caution colour.

- **Calendar.** A card at the agenda's right from 1280px, a button in the header below that and
  while the pane is open. A day with plans has a dot for each kind of them: an expense in ink,
  income, a transfer. Picking a day (`day`) scrolls the agenda to it and puts it on the selected
  fill; nothing is taken out of the agenda. Picking it again lets go of it, and paging the months or
  closing the calendar changes nothing.
- **One occurrence.** Clicking a recurring row opens this occurrence alone (`occurrence`) to change
  its own date or details without touching the rest of the series (moving it leaves the vacated day
  skipped so the series does not refill it), or to skip this time with Undo. Save as transaction,
  the check at a row's end, opens the transaction editor on the plan's values (dated as planned, or
  today if that is later) to check or change them; saving records the occurrence (`record`) and the
  agenda is there as it was. The row's menu has Edit this occurrence, Link an existing transaction
  (a searchable list of unlinked transactions of the same kind across the full history; confirming
  records the occurrence against the one chosen, which keeps its own date and details), and Skip
  this time (with Undo).
- **The series.** Edit series in the row's menu or in the occurrence editor (and clicking a one-off
  row) opens the plan with the transaction editor's fields, Repeats and First date (`plan`). Its
  title, a line under it and Delete series all say that they reach every operation still ahead. Saving writes the plan and its operations a year
  ahead, as ZenMoney's apps do; deleting a plan that something was recorded from ends it instead, so
  those transactions keep their plan. Switching between expense and income keeps only the categories
  that side lists: a plan is never a refund.

The editors open where a transaction's does: a pane in the calendar's place, a sheet below 1280px.

**Budget** is a month's limits or the year's table. The period control chooses between them, as a
month and a year are the period's two units: its picker opens with a Month | Year switch, and the
control names and steps the month or the year. The month's side, Expenses | Income, is in its card;
the year's table shows both. A limit covers every account, so while a filter is on the budget shows
only what was recorded, and a line over it says why: no limit, no bar, nothing left.

With Include repayments on, the monthly and yearly budgets show credit repayments on their own
row. Its plan comes from transfers in Schedule, and its actual comes from recorded repayments.
Safe to spend and Month trajectory reserve the cash for the repayments still ahead.

Archived categories start folded in the monthly cards and year table. Show archived reveals
their rows, marked Archived. Budget totals include the same historical amounts with those rows
folded.

- **Safe to spend.** The first card, for the month running now: the month's income, planned income
  included, less what was spent and what plans and limits still hold, until the month's last day,
  and that over the days left. One bar is the income: spent in ink, still planned in the transfer
  colour, the rest in the income colour, with the figures under it. When nothing is left it reads
  Short, in the negative colour, with no daily figure. A filter hides it.
- **Budget.** Expenses or income, as Breakdown has them. Planned, spent and left for the month
  count only the categories that have a plan; what the others took is one line under the figures. A
  category with plans on only some of its subcategories shows its sum, with no plan and no bar.
  Then each category, its subcategories indented under it and a line for what was recorded on the
  category itself. A row's name opens the month's transactions in it. At its end is what was spent
  and, after a slash, its limit, which is a field that reads as text until it is used (`Input`
  `quiet`): typed in place, saved on Enter or on leaving it. An empty field means ZenMoney's
  unlocked plan, the month's planned operations in that category, shown as the placeholder; with
  none, it says Set limit. Under it the bar is what was taken of the limit, and a line says how much
  is left. Over the limit, the bar is what was spent, the part past the limit in red, and the line
  says how much over. Cover overspending beside that amount sets the category’s monthly limit to
  exactly what was spent. A category without a limit has no bar. Income short of its plan is not
  overspending: its third figure is To go, in plain ink, and Above plan in green once more came in.
- **Month trajectory.** Income and spending day by day, solid to today and dotted through the plans,
  after the limits, with the projected balance.
- **Year.** The year's budget as one table, the year stepped in the title row (`year`, `←` `→`).
  Income, then expenses, each a total row that folds its categories away, and income less
  expenses at the foot; the twelve months across. A month up to this one has Plan, Actual and
  Left; a month ahead has Plan only. Left shows only against a plan: what is left of it in
  expenses, negative when overspent; in income, what is still to come in plain ink, or what came
  in over it in green. Left counts only what the plans cover, as in Budget, so a total's Left is not
  its Plan less its Actual while something has no plan. A rule opens each month, this month's in the
  primary colour, and the table opens on last month and this one. The category column stays put while the months scroll. No
  figure is ever cut: the figure columns share the width of the year's longest figure, the
  category column takes the width left over after the whole columns that fit, and the months snap
  to a column as they scroll. Figures leave the currency out; the card
  names it once ("Amounts in KZT"). Each plan cell is the Budget field in the table's `cell` look,
  and its context menu copies the plan, typed or unlocked, to the next month or to every month
  left in the year.

### Currency and month

ZenMoney's main currency and the day months start on are settings of the ZenMoney user, so they
sit on Settings in a "Currency and month" card of their own, first in its section, and its description
says they are saved in ZenMoney. Main currency is a combobox over ZenMoney's currencies, each "KZT ·
Kazakhstani Tenge", typed to filter. Month starts on day is a stepper, − and + around the day
(1–31), which can also be typed; its description says a month too short for the day starts on its
last day. Each saves when picked, with no Save button; every total, period and month on every
screen follows at once, and a change ZenMoney refuses is undone with a toast.

### Categories and payees

ZenMoney's category and payee lists, edited in place, so its apps see the same. They are kept
rarely, so they are not in the sidebar: two screens under Settings, `/settings/categories` and
`/settings/payees`, linked from Settings' list of sections and from the command menu. Settings stays lit in the sidebar on both. Each title has a
back link to Settings before it, and the column is Settings' width.

- **Categories.** One card listing active categories as ZenMoney nests them, one level deep: top-level
  categories by name, each with its subcategories by name indented under its icon. A row is the
  category's icon, its name, and a second line with where it is offered (Expenses, Income, or Not
  offered) and how many transactions use it. Show archived reveals archived categories with
  faded rows marked Archived. New sits at the end of the title row.
- **Payees.** ZenMoney's payee records only: a payee typed into one transaction without a record
  is not one and is not listed. A search at the end of the title row (`q`, `/` focuses it), then a
  card with the payees by name, case aside, so duplicates sit next to each other; the search
  matches the name and the bank's wording. Each row is the payee's logo, or its
  initial when it has none, the name and how many transactions use it. The list can run to thousands, so it is
  virtualised and scrolls inside its card, one row in the tab order and the arrows moving it.
- **The editor** is a sheet from the right (`EditorSheet`, the pane's width, the whole screen on a
  phone), open while `open` holds the record's id (or `new`): a link opens it, Back, Esc, × or a
  click outside close it. A category has its name beside its live chip, its parent (top level, or
  locked there while it has subcategories), its icon (a grid of ZenMoney's icons in its colour,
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

`/token` shows the ZenMoney token this browser keeps, for signing in to another client. It is not
in the sidebar: Settings links to it from its Account card, and the command menu has it. One card at
Settings' width: a warning first (a `negative` chip with a warning icon and the heading
"Attention", then a muted paragraph: the token opens the account with no time limit, apps use it in
place of a login and password, keep it safe and share it with no one), then Show token. Show token
turns into Hide token and reveals the token under it on a `muted` line in the monospace face,
selectable as a whole, with Copy beside it (under it on a phone) that reads Copied for two seconds.
The token is read from storage only when shown and is dropped when hidden, when the page is left
and when the tab is hidden; it never enters the URL, the title, history state or a log. In the demo
the card says there is no token instead of offering one, and on an AqMoney server, which has no
ZenMoney sign-in token, it says that (and that the token kept for Also write to ZenMoney, when that
is on, stays in the browser until it is turned off or the reader signs out); Settings does not link
to it there.

### Link with ZenMoney

On an AqMoney server Settings has one more card, under Sync, "Link with ZenMoney", with a muted
description (this account is a copy of the ZenMoney one). Two rows:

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

### Landing

`/` is the page for a reader with nothing on this device (design: `Track · Landing`). It shows the
app instead of describing it: a header (mark and name; the language and theme menus, then Star on
GitHub with a filled `savings` star at the right edge), a centred display title with one line under
it and the two actions, and the Overview on a laptop with the phone overlapping its right edge (the
phone alone on a phone screen). Two sections follow, each under a centred heading with one line:

- Savings and net worth, a bento of outlined tiles with the name and a line at the top of each: the
  Savings chart across the full width, then Changes over the period and Net worth side by side.
- Spending and transactions, a two-column grid of cards, each a screenshot on an outlined stage
  with the name and a line under it: Spending breakdown, Category trends, Month totals, and
  Transactions and receipts (the editor with a receipt open).

A footer with the name and a one-line note ends the page. Tiles and stages are the page's
`background` with a 1px `border` outline and a 24px radius; there is no raised or tinted surface
behind a screenshot. Screenshots are single cards of the demo at their real size, in the reader's
language and theme, taken from the running demo into `apps/web/public/landing/` with the card's
surface replaced by the page background, so a card sits in its tile in one tone; the editor keeps
its surface and outline, being a panel. A screenshot taller than its tile or stage runs out of the
bottom and fades into the background there. Headings and lines say what is on the screen in plain
words: no slogans, eyebrows, FAQ, reviews, pricing or closing call to action, and no entrance
animations; the page holds still.

## Motion

The preset's own transitions, kept restrained: popovers, menus and tooltips fade and zoom in about
100ms, sheets slide in 200ms, and colour changes on hover and press take 100 to 150ms. Nothing
springs, glides or bounces, and no animation is added by hand. Motion is there so a reader sees
where a layer came from, and nowhere else.

- Amounts never animate. Motion is for controls, not for money.
- Year Wrapped is the one exception to restraint: a card rises into place in half a second and its
  picture builds up piece by piece.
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
