import { useHotkey } from "@tanstack/react-hotkeys";
import { PlusIcon } from "@phosphor-icons/react";
import { Outlet, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useEffect, useRef } from "react";

import { AccountsPanel, AccountsStrip } from "#/components/blocks/accounts-panel/index.ts";
import { AppRail } from "#/components/blocks/app-rail/index.ts";
import {
  CommandPalette,
  preloadCommandPalette,
} from "#/components/blocks/command-palette/index.ts";
import { Button } from "#/components/ui/button.tsx";
import { Sheet, SheetContent, SheetTitle } from "#/components/ui/sheet.tsx";
import {
  NewTransactionSheet,
  preloadTransactionEditor,
  useNewTransaction,
} from "#/features/transaction-editor/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { hiddenGroups, setGroupHidden, panelCollapsed } from "#/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

import { SessionBanner } from "./session-banner.tsx";

// The three zones (DESIGN.md, Layout): rail, accounts panel, main zone. The panel is inline from
// the `lg` breakpoint and collapses to a strip of account chips, with its toggle inside it;
// below that it is a sheet the rail opens. On
// a phone the rail is a bar along the bottom and the main zone takes the whole width, with New
// transaction floating over its bottom right corner, one tap away on every screen that shows
// money. The app-wide shortcuts live here, next to the actions they run.
export function AppShell() {
  const navigate = useNavigate();
  const keep = useScreenSearch();
  const { account } = keep.account;
  const newTransaction = useNewTransaction();
  const matchRoute = useMatchRoute();
  // Settings, its Categories and Payees, and the token hold no transactions to add to.
  const floatNew = !matchRoute({ to: "/settings", fuzzy: true }) && !matchRoute({ to: "/token" });
  const wide = useMediaQuery("(min-width: 1024px)");
  const collapsed = useSelector(panelCollapsed.atom);
  const hidden = useSelector(hiddenGroups.atom);
  // Back closes the accounts sheet and the palette (lib/navigation.ts, overlays).
  const [sheetOpen, setSheetOpen] = useOverlay("accounts");
  const [paletteOpen, setPaletteOpen] = useOverlay("palette");
  // The sheet takes focus itself, so no row or figure inside it lights up as focused on open.
  const sheetRef = useRef<HTMLDivElement>(null);

  const panelOpen = wide ? !collapsed : sheetOpen;
  const togglePanel = () => (wide ? panelCollapsed.set(!collapsed) : setSheetOpen((o) => !o));
  const panelLabel = wide
    ? collapsed
      ? m.accounts_expand()
      : m.accounts_collapse()
    : sheetOpen
      ? m.rail_hide_accounts()
      : m.rail_show_accounts();
  // The toggle that was pressed is replaced by the other state's toggle: keep focus on it.
  const toggleFromButton = () => {
    togglePanel();
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-panel-toggle]")?.focus(),
    );
  };

  // The palette's commands and the new-transaction editor load on their own: fetch them once the
  // browser is idle after the first screen, so the first ⌘K or N has them.
  useEffect(() => {
    const preload = () => {
      preloadCommandPalette();
      preloadTransactionEditor();
    };
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(preload, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(preload, 2000);
    return () => clearTimeout(id);
  }, []);

  useHotkey(shortcuts.palette, () => setPaletteOpen((open) => !open));
  useHotkey(shortcuts.togglePanel, togglePanel);
  // each group's balances, as its eye in the panel hides them
  useHotkey(shortcuts.hideAccounts, () => setGroupHidden("accounts", !hidden.includes("accounts")));
  useHotkey(shortcuts.hideSavings, () => setGroupHidden("savings", !hidden.includes("savings")));
  useHotkey(shortcuts.hideDebts, () => setGroupHidden("debts", !hidden.includes("debts")));
  useHotkey(shortcuts.hideLoans, () => setGroupHidden("loans", !hidden.includes("loans")));
  // the screens, in the rail's order (`lib/shortcuts.ts` says why Option or Alt and a digit)
  useHotkey(shortcuts.overview, () => void navigate({ to: "/overview", search: keep.month }));
  useHotkey(
    shortcuts.transactions,
    () => void navigate({ to: "/transactions", search: { account } }),
  );
  useHotkey(shortcuts.plan, () => void navigate({ to: "/plan", search: keep.plan }));
  useHotkey(shortcuts.breakdown, () => void navigate({ to: "/analytics", search: keep.month }));
  useHotkey(shortcuts.savings, () => void navigate({ to: "/savings", search: keep.savings }));
  useHotkey(shortcuts.trends, () => void navigate({ to: "/trends", search: keep.trends }));
  useHotkey(shortcuts.newTransaction, newTransaction);

  return (
    <div
      data-slot="app-shell"
      className={cn(
        "relative flex h-dvh overflow-hidden bg-background max-sm:flex-col",
        // the button's height and its gap above the bar: pages end this much lower (Page)
        floatNew && "max-sm:[--fab-clearance:--spacing(15)]",
      )}
    >
      <AppRail
        panelOpen={panelOpen}
        panelLabel={panelLabel}
        onTogglePanel={togglePanel}
        onOpenPalette={() => setPaletteOpen(true)}
        onNewTransaction={newTransaction}
      />
      {/* On a phone the main zone clears the notch (viewport-fit=cover) and runs to the screen's
          sides and the bar: the page keeps the gutter and the gap above the bar inside its own
          scroll (Page), so the scroll indicator sits in the gutter and nothing scrolls under the bar. */}
      <div className="flex min-h-0 min-w-0 flex-1 gap-3 py-3 pr-3 max-sm:gap-2 max-sm:px-0 max-sm:pt-[max(0.5rem,env(safe-area-inset-top))] max-sm:pb-0">
        {wide && (
          <aside
            aria-label={m.accounts_title()}
            className={cn(
              "shrink-0 overflow-hidden rounded-2xl bg-surface transition-[width] duration-200 ease-out motion-reduce:transition-none",
              collapsed ? "w-strip" : "w-panel",
            )}
          >
            {collapsed ? (
              <AccountsStrip onExpand={toggleFromButton} />
            ) : (
              // at the panel's full width while the strip widens into it, so nothing reflows
              <div className="h-full w-panel overflow-y-auto py-5">
                <AccountsPanel onCollapse={toggleFromButton} />
              </div>
            )}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
          <SessionBanner />
          <Outlet />
        </div>
      </div>
      {/* After the screen and before the bar in the focus order; sheets and dialogs cover it. */}
      {floatNew && (
        <Button
          variant="floating"
          size="icon-lg"
          aria-label={m.transactions_new()}
          className="absolute right-4 bottom-[calc(4rem+env(safe-area-inset-bottom)+--spacing(3))] z-10 sm:hidden"
          onClick={newTransaction}
        >
          <PlusIcon />
        </Button>
      )}
      {!wide && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            ref={sheetRef}
            initialFocus={sheetRef}
            side="left"
            className="max-w-[calc(100vw-2rem)] overflow-y-auto py-5 data-[side=left]:w-panel"
          >
            <SheetTitle className="sr-only">{m.accounts_title()}</SheetTitle>
            <AccountsPanel onSelect={() => setSheetOpen(false)} />
          </SheetContent>
        </Sheet>
      )}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        panelLabel={panelLabel}
        onTogglePanel={togglePanel}
      />
      <NewTransactionSheet />
    </div>
  );
}
