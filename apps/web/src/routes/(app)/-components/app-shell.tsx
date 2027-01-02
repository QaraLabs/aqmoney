import { useAppHotkeys, useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { Outlet, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useEffect, useRef, useState } from "react";

import {
  AccountNewDialog,
  AccountsPanel,
  AccountsSheet,
  AccountsStrip,
} from "#/components/blocks/accounts-panel/index.ts";
import { AppRail } from "#/components/blocks/app-rail/index.ts";
import {
  CommandPalette,
  preloadCommandPalette,
} from "#/components/blocks/command-palette/index.ts";
import { MenuOrderDialog } from "#/components/menu-order-dialog.tsx";
import { PaneSlot } from "#/components/page.tsx";
import { Sheet, SheetContent, SheetTitle } from "#/components/ui/sheet.tsx";
import { SpareKey } from "#/features/account-key/index.ts";
import {
  NewTransactionSheet,
  useNewTransaction,
  useScanReceipt,
} from "#/features/transaction-editor/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import {
  hiddenGroups,
  panelCollapsed,
  panelEverywhere,
  setGroupHidden,
} from "@aqmoney/core/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { changeTheme, themeAtom, themePreferences } from "@aqmoney/core/lib/theme.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { SessionBanner } from "./session-banner.tsx";

// Wide screens share one sidebar for navigation and account filters. Below that the accounts open in
// a sheet: at the side, or on a phone from the bottom, under its Home.
export function AppShell() {
  const navigate = useNavigate();
  const newTransaction = useNewTransaction();
  const scanReceipt = useScanReceipt();
  const syncNow = useSyncNow();
  const matchRoute = useMatchRoute();
  const phone = usePhone();
  const wide = useMediaQuery("(min-width: 1024px)");
  const collapsed = useSelector(panelCollapsed.atom);
  const hidden = useSelector(hiddenGroups.atom);
  // Back closes the accounts sheet and the palette (lib/navigation.ts, overlays).
  const [sheetOpen, setSheetOpen] = useOverlay("accounts");
  const [paletteOpen, setPaletteOpen] = useOverlay("palette");
  // The sheet takes focus itself, so no row or figure inside it lights up as focused on open.
  const sheetRef = useRef<HTMLDivElement>(null);
  // where a screen's second panel is drawn (`Pane`)
  const [paneSlot, setPaneSlot] = useState<HTMLElement | null>(null);

  // off, the panel is beside the two pages it filters most (Settings, Layout)
  const everywhere = useSelector(panelEverywhere.atom);
  const beside =
    everywhere || Boolean(matchRoute({ to: "/overview" }) || matchRoute({ to: "/transactions" }));
  // on a wide screen it folds the sidebar, the accounts with it, whichever page is open
  const panelOpen = wide ? !collapsed : sheetOpen;
  const togglePanel = () => {
    if (wide) {
      panelCollapsed.set(!collapsed);
    } else {
      setSheetOpen((open) => !open);
    }
  };
  const panelLabel = wide
    ? panelOpen
      ? m.sidebar_collapse()
      : m.sidebar_expand()
    : sheetOpen
      ? m.rail_hide_accounts()
      : m.rail_show_accounts();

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
  useHotkey(shortcuts.hideReserves, () => setGroupHidden("reserves", !hidden.includes("reserves")));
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
      className="relative flex h-dvh overflow-hidden bg-background max-sm:flex-col"
    >
      <AppRail
        wide={wide}
        panelOpen={panelOpen}
        inlineAccounts={
          wide && beside ? collapsed ? <AccountsStrip /> : <AccountsPanel /> : undefined
        }
        onTogglePanel={togglePanel}
        onOpenPalette={() => setPaletteOpen(true)}
        onNewTransaction={newTransaction}
      />
      {/* The screen's panel, and a second one beside it while something is open, 8px from the
          window's edges and each other. In the glass look the screen is the window's own ground. On a phone
          it clears the notch (viewport-fit=cover) and runs to the sides, under the bar. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col max-sm:pt-[env(safe-area-inset-top)] sm:gap-2 sm:py-2 sm:pr-2 glass:sm:py-0 glass:sm:pr-0">
        <SessionBanner />
        <div className="flex min-h-0 flex-1 gap-2">
          <PaneSlot value={paneSlot}>
            <Outlet />
          </PaneSlot>
          <div ref={setPaneSlot} className="contents" />
        </div>
      </div>
      {phone && <AccountsSheet open={sheetOpen} onOpenChange={setSheetOpen} />}
      {!wide && !phone && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            ref={sheetRef}
            initialFocus={sheetRef}
            side="left"
            className="data-[side=left]:w-panel data-[side=left]:max-w-[calc(100vw-2rem)]"
          >
            <SheetTitle className="sr-only">{m.accounts_title()}</SheetTitle>
            <div className="min-h-0 overflow-y-auto overscroll-contain py-5">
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
      <AccountNewDialog />
      <SpareKey />
    </div>
  );
}
