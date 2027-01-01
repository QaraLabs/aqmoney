import { IoAdd, IoSearch, IoSettings, IoWallet } from "react-icons/io5";
import type { IconType } from "react-icons";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { PanelToggle } from "#/components/blocks/accounts-panel/index.ts";
import { preloadCommandPalette } from "#/components/blocks/command-palette/index.ts";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { useShown, useSidebarParts } from "#/components/layout-parts.ts";
import { Logo } from "#/components/logo.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { SyncButton } from "#/features/sync-status/index.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import { homePage, qaraAqsha } from "@aqmoney/core/lib/device-preferences.ts";
import { appName } from "#/lib/document-title.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import type { Shortcut } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { PhoneBar } from "./phone-bar.tsx";
import { SidebarResizer } from "./sidebar-resizer.tsx";

// The sidebar on a wide screen, an icon rail on a tablet, a bar on a phone. The sidebar folds to its
// icons in place, on every page alike: its toggle and each icon stay where they are, so what was
// under the pointer still is. The accounts share the column in either state, where the page has
// them (Settings, Layout); narrower, the rail opens them in a sheet.
export function AppRail(props: RailProps) {
  const phone = usePhone();
  const layout = useSidebarParts(!props.wide);
  const [, setArranging] = useOverlay("arrange-menu");
  if (phone) {
    return <PhoneBar onNewTransaction={props.onNewTransaction} />;
  }
  return (
    <LayoutMenu
      title={m.layout_sidebar()}
      layout={layout}
      accounts
      onArrange={() => setArranging(true)}
      // over the page, which its shadow falls on
      className="relative flex shrink-0 glass:z-10 glass:p-2 glass:pr-0"
    >
      {props.wide ? <Sidebar {...props} /> : <IconRail {...props} />}
      {props.wide && props.panelOpen && <SidebarResizer />}
    </LayoutMenu>
  );
}

/** In the glass look the column is a pane of its own, 8px from the window's edges. */
const sidebarGlass = "glass:rounded-panel glass:material glass:material-thick";

interface RailProps {
  wide: boolean;
  /** Absent on a page that leaves the accounts out, and where they open in a sheet. */
  inlineAccounts?: React.ReactNode;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenPalette: () => void;
  onNewTransaction: () => void;
}

/** The screens with Accounts after the first, as the icon rail lists them. */
function withAccounts<T>(screens: ReadonlyArray<T>): Array<T | "accounts"> {
  return [...screens.slice(0, 1), "accounts", ...screens.slice(1)];
}

function useRail() {
  const matchRoute = useMatchRoute();
  const shown = useShown("sidebar");
  const screens = useScreens().map((screen) => ({
    ...screen,
    active: Boolean(matchRoute({ to: screen.link.to })),
  }));
  return {
    screens,
    /** Those the reader kept (`LayoutMenu`); Overview always stays. */
    kept: screens.filter(({ id }) => id === "overview" || shown(id)),
    accountsShown: shown("accounts"),
    accounts: useScreenSearch().accounts.accounts,
    // Categories and Payees are reached from Settings, so Settings stays lit on them
    settingsActive: Boolean(matchRoute({ to: "/settings", fuzzy: true })),
  };
}

function Sidebar({
  inlineAccounts,
  panelOpen,
  onTogglePanel,
  onOpenPalette,
  onNewTransaction,
}: RailProps) {
  const shown = useShown("sidebar");
  const { kept, accounts, settingsActive } = useRail();
  const side = panelOpen ? "top" : "right";
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col gap-4 overflow-y-auto p-3",
        sidebarGlass,
        panelOpen ? "w-sidebar glass:w-[calc(var(--spacing-sidebar)-var(--spacing)*2)]" : "w-rail",
      )}
    >
      <div className="flex h-10 shrink-0 items-center">
        <PanelToggle expanded={panelOpen} onToggle={onTogglePanel} />
        {panelOpen && <RailMark />}
        {panelOpen && shown("search") && (
          <RailItem label={m.shortcut_search()} shortcut={shortcuts.palette} side="right">
            <Button
              variant="quiet"
              size="sidebar"
              className="ml-auto w-auto"
              onClick={onOpenPalette}
              onPointerEnter={preloadCommandPalette}
              onFocus={preloadCommandPalette}
            >
              <IoSearch />
            </Button>
          </RailItem>
        )}
      </div>
      <nav aria-label={m.rail_label()} className="flex shrink-0 flex-col gap-0.5">
        {kept.map((screen) => (
          <SideItem
            key={screen.id}
            icon={screen.icon}
            label={screen.label}
            shortcut={screen.shortcut}
            active={screen.active}
            folded={!panelOpen}
            render={<Link {...screen.link} />}
          />
        ))}
      </nav>
      {!panelOpen && (
        <RailItem label={m.transactions_new()} shortcut={shortcuts.newTransaction} side="right">
          <Button variant="secondary" size="sidebar" onClick={onNewTransaction}>
            <IoAdd />
          </Button>
        </RailItem>
      )}
      {inlineAccounts ? (
        <aside
          aria-label={m.accounts_title()}
          className={cn(
            "-mx-3 min-h-40 flex-1",
            panelOpen ? "overflow-y-auto px-3" : "overflow-hidden",
          )}
        >
          {inlineAccounts}
        </aside>
      ) : (
        <span className="flex-1" />
      )}
      {/* 3px in, so the icons stand under those above */}
      <div className={cn("flex shrink-0 justify-between px-0.75", !panelOpen && "flex-col")}>
        <SyncButton side={side} size="icon" />
        <RailItem
          label={m.nav_settings()}
          shortcut={shortcuts.settings}
          side={side}
          active={settingsActive}
        >
          <Button
            variant="quiet"
            size="icon"
            render={<Link to="/settings" search={{ accounts }} />}
            role="link"
            nativeButton={false}
          >
            <IoSettings />
          </Button>
        </RailItem>
      </div>
    </div>
  );
}

// One line of the sidebar. The one you are on is on the `selected` fill in full ink. Its shortcut
// shows while it is pointed at or focused. Folded, it is its icon in the same place, and a tooltip.
function SideItem({
  icon: Icon,
  label,
  shortcut,
  active = false,
  folded,
  render,
}: {
  icon: IconType;
  label: string;
  shortcut: Shortcut;
  active?: boolean;
  folded: boolean;
  /** The link to its page. */
  render: React.ReactElement;
}) {
  const caps = useShortcutCaps();
  if (folded) {
    return (
      <RailItem label={label} shortcut={shortcut} side="right" active={active}>
        <Button variant="quiet" size="sidebar" render={render} role="link" nativeButton={false}>
          <Icon />
        </Button>
      </RailItem>
    );
  }
  return (
    <Button
      variant="quiet"
      size="sidebar"
      className="data-active:bg-surface-raised data-active:text-foreground"
      data-active={active || undefined}
      aria-current={active ? "page" : undefined}
      render={render}
      role="link"
      nativeButton={false}
    >
      <Icon data-icon="inline-start" />
      <span className="truncate">{label}</span>
      <ShortcutKeys
        keys={caps(shortcut)}
        className="ml-auto hidden group-hover/button:flex group-focus-visible/button:flex"
      />
    </Button>
  );
}

/** The rail on a tablet: 48px buttons, the accounts in a sheet. */
function IconRail({ panelOpen, onTogglePanel, onNewTransaction }: RailProps) {
  const { kept, accountsShown, accounts, settingsActive } = useRail();
  return (
    <nav
      aria-label={m.rail_label()}
      className={cn(
        "flex w-rail shrink-0 flex-col items-center gap-1 overflow-y-auto pt-2 pb-3",
        sidebarGlass,
      )}
    >
      <RailMark />
      {withAccounts(kept).map((screen) =>
        screen === "accounts" ? (
          accountsShown && (
            <RailItem
              key={screen}
              label={panelOpen ? m.rail_hide_accounts() : m.rail_show_accounts()}
              shortcut={shortcuts.togglePanel}
              side="right"
            >
              <Button
                variant="quiet"
                size="icon-lg"
                aria-expanded={panelOpen}
                onClick={onTogglePanel}
              >
                <IoWallet />
              </Button>
            </RailItem>
          )
        ) : (
          <RailItem
            key={screen.id}
            label={screen.label}
            shortcut={screen.shortcut}
            side="right"
            active={screen.active}
          >
            <Button
              variant="quiet"
              size="icon-lg"
              render={<Link {...screen.link} />}
              role="link"
              nativeButton={false}
            >
              <screen.icon />
            </Button>
          </RailItem>
        ),
      )}
      <Separator className="my-1 data-horizontal:w-8" />
      <RailItem label={m.transactions_new()} shortcut={shortcuts.newTransaction} side="right">
        <Button variant="secondary" size="icon-lg" onClick={onNewTransaction}>
          <IoAdd />
        </Button>
      </RailItem>
      <span className="flex-1" />
      <SyncButton side="right" size="icon-lg" />
      <RailItem
        label={m.nav_settings()}
        shortcut={shortcuts.settings}
        side="right"
        active={settingsActive}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          render={<Link to="/settings" search={{ accounts }} />}
          role="link"
          nativeButton={false}
        >
          <IoSettings />
        </Button>
      </RailItem>
    </nav>
  );
}

// One rail button with its tooltip. The button is the tooltip's trigger and is named by the
// label. The active screen's button is on the `selected` fill in full ink, as a navigation rail marks
// where you are; the rest are muted.

export function RailItem({
  label,
  shortcut,
  side,
  active = false,
  children,
}: {
  label: string;
  shortcut?: Shortcut;
  side: "right" | "top";
  active?: boolean;
  children: React.ReactElement<React.ComponentProps<typeof Button>>;
}) {
  const caps = useShortcutCaps();
  return (
    <Tooltip>
      <TooltipTrigger
        render={children}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        data-active={active || undefined}
        className="data-active:bg-surface-raised data-active:text-foreground"
      />
      <TooltipContent side={side}>
        {label}
        {shortcut && <ShortcutKeys keys={caps(shortcut)} />}
      </TooltipContent>
    </Tooltip>
  );
}

// The mark at the top: a link to the reader's home page with no filters, level with the main zone's first line. Shared with the shell's loading frame,
// so the mark stays put when the session opens.
export function RailMark() {
  const home = useSelector(homePage.atom);
  const inverted = useSelector(qaraAqsha.atom);
  return (
    <div className="flex shrink-0 items-center max-sm:hidden">
      <Link
        to={home}
        search={{}}
        aria-label={m.nav_home({ name: appName(inverted) })}
        className="flex h-10 items-center rounded-xl px-3 outline-none"
      >
        <Logo inverted={inverted} className="h-5" aria-hidden />
      </Link>
    </div>
  );
}
