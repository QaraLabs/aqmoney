import { useAppHotkeys, useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { PlusIcon, QrCodeIcon, XIcon } from "@phosphor-icons/react";
import { Outlet, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

import { AccountsPanel, AccountsStrip } from "#/components/blocks/accounts-panel/index.ts";
import { AppRail } from "#/components/blocks/app-rail/index.ts";
import {
  CommandPalette,
  preloadCommandPalette,
} from "#/components/blocks/command-palette/index.ts";
import { MenuOrderDialog } from "#/components/menu-order-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "#/components/ui/sheet.tsx";
import {
  NewTransactionSheet,
  useNewTransaction,
  useScanReceipt,
} from "#/features/transaction-editor/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import {
  hiddenGroups,
  panelCollapsed,
  panelEverywhere,
  setGroupHidden,
} from "#/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { changeTheme, themeAtom, themePreferences } from "#/lib/theme.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

import { SessionBanner } from "./session-banner.tsx";

// The three zones (DESIGN.md, Layout): rail, accounts panel, main zone. The panel is inline from
// the `lg` breakpoint and collapses to a strip of account chips, with its toggle inside it;
// below that it is a sheet the rail opens. On
// a phone the rail is a bar along the bottom and the main zone takes the whole width, with New
// transaction and Scan receipt floating over its bottom right corner, one tap away on every screen that shows
// money. The app-wide shortcuts live here, next to the actions they run.
export function AppShell() {
  const navigate = useNavigate();
  const newTransaction = useNewTransaction();
  const scanReceipt = useScanReceipt();
  const syncNow = useSyncNow();
  const matchRoute = useMatchRoute();
  // Settings, its Categories and Payees, and the token hold no transactions to add to.
  const floatNew = !matchRoute({ to: "/settings", fuzzy: true }) && !matchRoute({ to: "/token" });
  const phone = useMediaQuery("(max-width: 639px)");
  const wide = useMediaQuery("(min-width: 1280px)");
  const collapsed = useSelector(panelCollapsed.atom);
  const hidden = useSelector(hiddenGroups.atom);
  // Back closes the accounts sheet and the palette (lib/navigation.ts, overlays).
  const [sheetOpen, setSheetOpen] = useOverlay("accounts");
  const [paletteOpen, setPaletteOpen] = useOverlay("palette");
  // The sheet takes focus itself, so no row or figure inside it lights up as focused on open.
  const sheetRef = useRef<HTMLDivElement>(null);

  // off, the panel is beside the two pages it filters most (Settings, Layout)
  const everywhere = useSelector(panelEverywhere.atom);
  const beside =
    everywhere || Boolean(matchRoute({ to: "/overview" }) || matchRoute({ to: "/transactions" }));
  const panelOpen = wide ? beside && !collapsed : sheetOpen;
  const togglePanel = () => {
    if (!wide) return setSheetOpen((open) => !open);
    if (beside) return panelCollapsed.set(!collapsed);
    // asked for on a page that leaves it out: it comes back to every page
    panelEverywhere.set(true);
    panelCollapsed.set(false);
  };
  const panelLabel = wide
    ? panelOpen
      ? m.accounts_collapse()
      : m.accounts_expand()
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

  // Fetch the palette commands once the browser is idle after the first screen.
  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(preloadCommandPalette, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(preloadCommandPalette, 2000);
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
  const assigned = useAppHotkeys();
  useHotkeys(
    useScreens().flatMap((screen) => {
      // `useHotkeys` takes keys, not app hotkeys: pass the reader's, and skip an unassigned one
      const { hotkey } = assigned[screen.shortcut.id];
      return hotkey ? [{ hotkey, callback: () => void navigate(screen.link) }] : [];
    }),
  );
  useHotkey(shortcuts.newTransaction, newTransaction);
  useHotkey(shortcuts.scanReceipt, scanReceipt);
  useHotkey(shortcuts.syncNow, () => syncNow.mutate());
  // these keep the accounts filter, as the command menu does
  const search = { accounts: useScreenSearch().accounts.accounts };
  useHotkey(shortcuts.settings, () => void navigate({ to: "/settings", search }));
  useHotkey(shortcuts.categories, () => void navigate({ to: "/settings/categories", search }));
  useHotkey(shortcuts.payees, () => void navigate({ to: "/settings/payees", search }));
  // system, dark, light, and round again
  useHotkey(shortcuts.switchTheme, () => {
    const next = themePreferences.indexOf(themeAtom.get()) + 1;
    changeTheme(themePreferences[next % themePreferences.length]);
  });

  return (
    <div
      data-slot="app-shell"
      className={cn(
        "relative flex h-dvh overflow-hidden bg-background max-sm:flex-col",
        // the two buttons, the gap between and the one above the bar: pages end this much lower (Page)
        floatNew && "max-sm:[--fab-clearance:--spacing(27)]",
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
        {wide && beside && (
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
        <div className="absolute right-4 bottom-[calc(4rem+env(safe-area-inset-bottom)+--spacing(3))] z-10 flex flex-col items-center gap-3 sm:hidden">
          <Button
            variant="floating-quiet"
            size="icon"
            aria-label={m.receipt_scan()}
            // the tap reaches past the small button, half way to the one under it
            className="relative after:absolute after:-inset-1.5"
            onClick={scanReceipt}
          >
            <QrCodeIcon />
          </Button>
          <Button
            variant="floating"
            size="icon-lg"
            aria-label={m.transactions_new()}
            onClick={() => {
              // Mobile browsers need the amount to mount and take focus within this tap.
              flushSync(newTransaction);
            }}
          >
            <PlusIcon />
          </Button>
        </div>
      )}
      {!wide && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            ref={sheetRef}
            initialFocus={sheetRef}
            side={phone ? "bottom" : "left"}
            className="data-[side=bottom]:max-h-[94dvh] data-[side=bottom]:rounded-t-4xl data-[side=left]:w-panel data-[side=left]:max-w-[calc(100vw-2rem)]"
            showCloseButton={!phone}
          >
            {phone ? (
              <div className="flex items-center justify-between px-4 pt-3">
                <SheetTitle>{m.accounts_title()}</SheetTitle>
                <SheetClose
                  render={<Button variant="quiet" size="icon-sm" aria-label={m.close()} />}
                >
                  <XIcon />
                </SheetClose>
              </div>
            ) : (
              <SheetTitle className="sr-only">{m.accounts_title()}</SheetTitle>
            )}
            <div className="min-h-0 overflow-y-auto overscroll-contain py-5 max-sm:pt-0 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
              <AccountsPanel onSelect={() => setSheetOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      )}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        panelLabel={panelLabel}
        onTogglePanel={togglePanel}
      />
      <MenuOrderDialog />
      <NewTransactionSheet />
    </div>
  );
}
