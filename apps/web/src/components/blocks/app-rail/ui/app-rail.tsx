import {
  IconContext,
  DotsThreeIcon,
  GearSixIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SparkleIcon,
  WalletIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { PanelToggle } from "#/components/blocks/accounts-panel/index.ts";
import { preloadCommandPalette } from "#/components/blocks/command-palette/index.ts";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { useShown, useSidebarParts } from "#/components/layout-parts.ts";
import { Logo } from "#/components/logo.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { SyncButton } from "#/features/sync-status/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import { homePage, qaraAqsha } from "#/lib/device-preferences.ts";
import { appName } from "#/lib/document-title.ts";
import type { Screen } from "#/lib/layout.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { shortcuts, useShortcutCaps, type Shortcut } from "#/lib/shortcuts.ts";
import { wrappedSeasonYear } from "#/lib/wrapped-season.ts";
import { m } from "#/shared/i18n/messages.js";

// The named sidebar folds to the same icon rail used on tablets. When accounts
// are inline, their list and the page links share that one column in either state.
export function AppRail(props: RailProps) {
  const phone = !useMediaQuery("(min-width: 640px)");
  const labelled =
    useMediaQuery("(min-width: 1024px)") && (!props.inlineAccounts || props.panelOpen);
  const layout = useSidebarParts(!props.inlineAccounts);
  const [, setArranging] = useOverlay("arrange-menu");
  if (phone) return <PhoneBar {...props} />;
  return (
    <LayoutMenu
      title={m.layout_sidebar()}
      layout={layout}
      accounts
      onArrange={() => setArranging(true)}
      className="flex shrink-0"
    >
      {labelled ? <Sidebar {...props} /> : <IconRail {...props} />}
    </LayoutMenu>
  );
}

interface RailProps {
  inlineAccounts?: React.ReactNode;
  panelOpen: boolean;
  panelLabel: string;
  onTogglePanel: () => void;
  onOpenPalette: () => void;
  onNewTransaction: () => void;
}

/** The screens with Accounts after the first, as every form lists them. */
function withAccounts<T>(screens: readonly T[]): (T | "accounts")[] {
  return [...screens.slice(0, 1), "accounts", ...screens.slice(1)];
}

/** Those the reader kept (`LayoutMenu`); Overview always stays. */
function useKept<T extends { id: Screen }>(
  screens: readonly T[],
  inline: boolean,
): (T | "accounts")[] {
  const shown = useShown("sidebar");
  return withAccounts(screens).filter((screen) =>
    screen === "accounts" ? !inline && shown(screen) : screen.id === "overview" || shown(screen.id),
  );
}

function useRail() {
  const matchRoute = useMatchRoute();
  const screens = useScreens().map((screen) => ({
    ...screen,
    active: Boolean(matchRoute({ to: screen.link.to })),
  }));
  return {
    screens,
    accounts: useScreenSearch().accounts.accounts,
    // Categories and Payees are reached from Settings, so Settings stays lit on them
    settingsActive: Boolean(matchRoute({ to: "/settings", fuzzy: true })),
  };
}

// The seasonal link is outside the numbered screens and never changes their shortcut order.
function wrappedLink() {
  const today = new Date();
  const year = wrappedSeasonYear(today);
  if (year === undefined) return;
  return {
    label: m.wrapped_title({ year: String(year) }),
    search: { year: year === today.getFullYear() ? undefined : year },
  };
}

function Sidebar({ inlineAccounts, panelOpen, onTogglePanel, onOpenPalette }: RailProps) {
  const { screens, accounts, settingsActive } = useRail();
  const kept = useKept(screens, Boolean(inlineAccounts));
  const shown = useShown("sidebar");
  const wrapped = wrappedLink();
  return (
    <div className="flex w-sidebar shrink-0 flex-col gap-4 overflow-y-auto p-3">
      <div className="flex h-10 shrink-0 items-center">
        <RailMark labelled />
        <span className="flex-1" />
        {shown("search") && (
          <RailItem label={m.shortcut_search()} shortcut={shortcuts.palette} side="right">
            <Button
              variant="quiet"
              size="icon-sm"
              onClick={onOpenPalette}
              onPointerEnter={preloadCommandPalette}
              onFocus={preloadCommandPalette}
            >
              <MagnifyingGlassIcon />
            </Button>
          </RailItem>
        )}
        <SyncButton side="right" size="icon-sm" />
        {inlineAccounts && <PanelToggle expanded onToggle={onTogglePanel} />}
      </div>
      <nav aria-label={m.rail_label()} className="flex shrink-0 flex-col gap-0.5">
        {kept.map((screen) =>
          screen === "accounts" ? (
            <SideItem
              key={screen}
              icon={WalletIcon}
              label={m.accounts_title()}
              shortcut={shortcuts.togglePanel}
              aria-expanded={panelOpen}
              onClick={onTogglePanel}
            />
          ) : (
            <SideItem
              key={screen.id}
              icon={screen.icon}
              label={screen.label}
              shortcut={screen.shortcut}
              active={screen.active}
              render={<Link {...screen.link} />}
            />
          ),
        )}
        {wrapped && (
          <SideItem
            icon={SparkleIcon}
            label={wrapped.label}
            render={<Link to="/wrapped" search={wrapped.search} />}
          />
        )}
      </nav>
      {inlineAccounts ? (
        <aside
          aria-label={m.accounts_title()}
          className="-mx-3 min-h-40 flex-1 overflow-y-auto px-3"
        >
          {inlineAccounts}
        </aside>
      ) : (
        <span className="flex-1" />
      )}
      <div>
        <SideItem
          icon={GearSixIcon}
          label={m.nav_settings()}
          shortcut={shortcuts.settings}
          active={settingsActive}
          render={<Link to="/settings" search={{ accounts }} />}
        />
      </div>
    </div>
  );
}

// One line of the sidebar. The one you are on is on the `selected` fill in full ink with its icon
// filled. Its shortcut shows while it is pointed at or focused.
function SideItem({
  icon: Icon,
  label,
  shortcut,
  active = false,
  render,
  ...props
}: Pick<React.ComponentProps<typeof Button>, "onClick" | "aria-expanded"> & {
  icon: PhosphorIcon;
  label: string;
  shortcut?: Shortcut;
  active?: boolean;
  /** The link for an item that goes to a page. */
  render?: React.ReactElement;
}) {
  const caps = useShortcutCaps();
  return (
    <IconContext.Provider value={active ? filled : regular}>
      <Button
        variant="quiet"
        size="sidebar"
        className="data-active:bg-surface-raised data-active:text-foreground"
        data-active={active || undefined}
        aria-current={active ? "page" : undefined}
        render={render}
        role={render ? "link" : undefined}
        nativeButton={render === undefined}
        {...props}
      >
        <Icon data-icon="inline-start" />
        <span className="truncate">{label}</span>
        {shortcut && (
          <ShortcutKeys
            keys={caps(shortcut)}
            className="ml-auto hidden group-hover/button:flex group-focus-visible/button:flex"
          />
        )}
      </Button>
    </IconContext.Provider>
  );
}

function IconRail({
  inlineAccounts,
  panelOpen,
  panelLabel,
  onTogglePanel,
  onOpenPalette,
  onNewTransaction,
}: RailProps) {
  const { screens, accounts, settingsActive } = useRail();
  const kept = useKept(screens, Boolean(inlineAccounts));
  const wrapped = wrappedLink();
  const shown = useShown("sidebar");
  const size = inlineAccounts ? "icon" : "icon-lg";
  return (
    <nav
      aria-label={m.rail_label()}
      className="flex w-rail shrink-0 flex-col items-center gap-1 overflow-y-auto pt-2 pb-3"
    >
      <RailMark />
      {inlineAccounts && <PanelToggle expanded={false} onToggle={onTogglePanel} side="right" />}
      {kept.map((screen) =>
        screen === "accounts" ? (
          <RailItem key={screen} label={panelLabel} shortcut={shortcuts.togglePanel} side="right">
            <Button variant="quiet" size={size} aria-expanded={panelOpen} onClick={onTogglePanel}>
              <WalletIcon />
            </Button>
          </RailItem>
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
              size={size}
              render={<Link {...screen.link} />}
              nativeButton={false}
            >
              <screen.icon />
            </Button>
          </RailItem>
        ),
      )}
      {wrapped && (
        <RailItem label={wrapped.label} side="right">
          <Button
            variant="quiet"
            size={size}
            nativeButton={false}
            role="link"
            render={<Link to="/wrapped" search={wrapped.search} />}
          >
            <SparkleIcon />
          </Button>
        </RailItem>
      )}
      <Separator className="my-1 data-horizontal:w-8" />
      <RailItem label={m.transactions_new()} shortcut={shortcuts.newTransaction} side="right">
        <Button variant="secondary" size={size} onClick={onNewTransaction}>
          <PlusIcon />
        </Button>
      </RailItem>
      {inlineAccounts ? (
        <aside aria-label={m.accounts_title()} className="min-h-36 w-full flex-1 overflow-hidden">
          {inlineAccounts}
        </aside>
      ) : (
        <span className="flex-1" />
      )}
      {shown("search") && (
        <RailItem label={m.palette_title()} shortcut={shortcuts.palette} side="right">
          {/* about to be opened: fetch the palette's commands now if the idle preload has not */}
          <Button
            variant="quiet"
            size={size}
            onClick={onOpenPalette}
            onPointerEnter={preloadCommandPalette}
            onFocus={preloadCommandPalette}
          >
            <MagnifyingGlassIcon />
          </Button>
        </RailItem>
      )}
      <SyncButton side="right" size={size} />
      <RailItem
        label={m.nav_settings()}
        shortcut={shortcuts.settings}
        side="right"
        active={settingsActive}
      >
        <Button
          variant="quiet"
          size={size}
          render={<Link to="/settings" search={{ accounts }} />}
          nativeButton={false}
        >
          <GearSixIcon />
        </Button>
      </RailItem>
    </nav>
  );
}

function PhoneBar({ panelOpen, onTogglePanel }: RailProps) {
  const { screens, settingsActive } = useRail();
  return (
    <nav
      aria-label={m.rail_label()}
      className="order-last flex h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 items-center justify-around gap-0.5 px-1 pb-[env(safe-area-inset-bottom)]"
    >
      {withAccounts(screens.filter((screen) => screen.onPhoneBar)).map((screen) =>
        screen === "accounts" ? (
          <BarItem
            key={screen}
            icon={WalletIcon}
            label={m.accounts_title()}
            aria-haspopup="dialog"
            aria-expanded={panelOpen}
            onClick={onTogglePanel}
          />
        ) : (
          <BarItem
            key={screen.id}
            icon={screen.icon}
            label={screen.label}
            active={screen.active}
            aria-current={screen.active ? "page" : undefined}
            render={<Link {...screen.link} />}
            nativeButton={false}
          />
        ),
      )}
      <MoreSheet
        screens={screens.filter((screen) => !screen.onPhoneBar)}
        settingsActive={settingsActive}
      />
    </nav>
  );
}

function BarItem({
  icon: Icon,
  label,
  active = false,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "className" | "size" | "variant"> & {
  icon: PhosphorIcon;
  label: string;
  active?: boolean;
}) {
  return (
    <IconContext.Provider value={active ? filled : regular}>
      <Button
        variant="quiet"
        size="bar"
        className="flex-1 data-active:bg-surface-raised data-active:text-foreground"
        data-active={active || undefined}
        {...props}
      >
        <Icon />
        <span className="max-w-full truncate">{label}</span>
      </Button>
    </IconContext.Provider>
  );
}

// More, on a phone only: the bar's fifth item, a sheet from the bottom with what does not fit on
// the bar. Picking a page closes it.
function MoreSheet({
  screens,
  settingsActive,
}: {
  screens: ReturnType<typeof useScreens>;
  settingsActive: boolean;
}) {
  const matchRoute = useMatchRoute();
  const active = settingsActive || screens.some(({ link }) => matchRoute({ to: link.to }));
  // Back closes it (lib/navigation.ts, overlays).
  const [open, setOpen] = useOverlay("more");
  const keep = useScreenSearch();
  const { accounts } = keep.accounts;
  const close = () => setOpen(false);
  const wrapped = wrappedLink();
  return (
    <>
      <BarItem
        icon={DotsThreeIcon}
        label={m.nav_more()}
        active={active}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-2">
            <SheetTitle>{m.nav_more()}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-1 px-2">
            {screens.map(({ id, label, icon: Icon, link }) => (
              <MoreItem
                key={id}
                active={Boolean(matchRoute({ to: link.to }))}
                render={<Link {...link} onClick={close} />}
              >
                <Icon data-icon="inline-start" />
                {label}
              </MoreItem>
            ))}
            {wrapped && (
              <MoreItem render={<Link to="/wrapped" search={wrapped.search} onClick={close} />}>
                <SparkleIcon data-icon="inline-start" />
                {wrapped.label}
              </MoreItem>
            )}
            <MoreItem
              active={settingsActive}
              render={<Link to="/settings" search={{ accounts }} onClick={close} />}
            >
              <GearSixIcon data-icon="inline-start" />
              {m.nav_settings()}
            </MoreItem>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

// One row of the More sheet: a full-width 48px button, a link when it goes to a page, on the
// `selected` fill when that page is open.
function MoreItem({
  active = false,
  render,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "render"> & {
  active?: boolean;
  /** The link for a row that goes to a page. */
  render?: React.ReactElement;
}) {
  return (
    <IconContext.Provider value={active ? filled : regular}>
      <Button
        variant="ghost"
        size="lg"
        className="w-full justify-start data-active:bg-surface-raised"
        data-active={active || undefined}
        aria-current={active ? "page" : undefined}
        render={render}
        role={render ? "link" : undefined}
        nativeButton={render === undefined}
        {...props}
      />
    </IconContext.Provider>
  );
}

// One rail button with its tooltip. The button is the tooltip's trigger and is named by the
// label. The active screen's button is on the `selected` fill in full ink with its icon filled,
// as a navigation rail marks where you are; the rest are outlined and muted.
const filled = { weight: "fill" } as const;
const regular = { weight: "regular" } as const;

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
      <IconContext.Provider value={active ? filled : regular}>
        <TooltipTrigger
          render={children}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          data-active={active || undefined}
          className="data-active:bg-surface-raised data-active:text-foreground"
        />
      </IconContext.Provider>
      <TooltipContent side={side}>
        {label}
        {shortcut && <ShortcutKeys keys={caps(shortcut)} />}
      </TooltipContent>
    </Tooltip>
  );
}

// The mark at the top: a link to the reader's home page with no filters, level with the main zone's first line. Shared with the shell's loading frame,
// so the mark stays put when the session opens.
export function RailMark({ labelled = false }: { labelled?: boolean }) {
  const home = useSelector(homePage.atom);
  const inverted = useSelector(qaraAqsha.atom);
  const name = appName(inverted);
  return (
    <div className="flex shrink-0 items-center max-sm:hidden">
      <Link
        to={home}
        search={{}}
        aria-label={m.nav_home({ name })}
        className="flex h-10 items-center gap-2.5 rounded-xl px-3 type-title outline-none"
      >
        <Logo inverted={inverted} className="h-5" aria-hidden />
        {labelled && name}
      </Link>
    </div>
  );
}
