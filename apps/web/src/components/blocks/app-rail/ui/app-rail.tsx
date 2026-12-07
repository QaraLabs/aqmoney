import {
  IconContext,
  ArrowsLeftRightIcon,
  CalendarCheckIcon,
  ChartLineUpIcon,
  ChartPieSliceIcon,
  CommandIcon,
  DotsThreeIcon,
  GearSixIcon,
  PiggyBankIcon,
  PlusIcon,
  SidebarSimpleIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { preloadCommandPalette } from "#/components/blocks/command-palette/index.ts";
import { Logo } from "#/components/logo.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { SyncButton } from "#/features/sync-status/index.ts";
import { preloadTransactionEditor } from "#/features/transaction-editor/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { homePage } from "#/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { shortcuts, useShortcutCaps, type Shortcut } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The rail (DESIGN.md, Layout): the mark, the screens that exist, New transaction under a short
// rule, and at the bottom the accounts
// sheet (below `lg`, where the panel is a sheet; wider, the panel has its own toggle), the
// command menu, sync and settings. 48px buttons with 24px icons and tooltips that
// name the shortcut; the active screen sits on the `selected` fill. Moving between screens keeps
// the selected account and the period the screens share (`useScreenSearch`).
//
// On a phone (below `sm`) the rail is a bar along the bottom of the screen, in thumb reach, above
// the home indicator (the safe area): five 48px targets, which fit a 320px screen. Overview,
// Transactions, Breakdown and Savings, the screens used most, then More, a sheet with Plan, Trends,
// the accounts and Settings; More is on the `selected` fill while one of its pages is open. The mark,
// the command menu and sync stay off the bar: a phone has no keyboard to drive the menu, the
// screen title names the place, and sync is in Settings. New transaction stays off it too: on a
// phone it floats over the screen (AppShell).
export function AppRail({
  panelOpen,
  panelLabel,
  onTogglePanel,
  onOpenPalette,
  onNewTransaction,
}: {
  panelOpen: boolean;
  panelLabel: string;
  onTogglePanel: () => void;
  onOpenPalette: () => void;
  onNewTransaction: () => void;
}) {
  const matchRoute = useMatchRoute();
  const keep = useScreenSearch();
  const { account } = keep.account;
  const phone = !useMediaQuery("(min-width: 640px)");
  const side = phone ? "top" : "right";
  const trendsActive = Boolean(matchRoute({ to: "/trends" }));
  const planActive = Boolean(matchRoute({ to: "/plan" }));
  // Categories and Payees are reached from Settings, so Settings stays lit on them
  const settingsActive = Boolean(matchRoute({ to: "/settings", fuzzy: true }));

  return (
    <nav
      aria-label={m.rail_label()}
      className="flex shrink-0 items-center max-sm:order-last max-sm:h-[calc(4rem+env(safe-area-inset-bottom))] max-sm:justify-around max-sm:px-1 max-sm:pb-[env(safe-area-inset-bottom)] sm:w-rail sm:flex-col sm:gap-2 sm:pb-4"
    >
      <RailMark />
      <RailItem
        label={m.nav_overview()}
        shortcut={shortcuts.overview}
        side={side}
        active={Boolean(matchRoute({ to: "/overview" }))}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          render={<Link to="/overview" search={keep.month} />}
          nativeButton={false}
        >
          <SquaresFourIcon />
        </Button>
      </RailItem>
      <RailItem
        label={m.nav_transactions()}
        shortcut={shortcuts.transactions}
        side={side}
        active={Boolean(matchRoute({ to: "/transactions" }))}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          render={<Link to="/transactions" search={{ account }} />}
          nativeButton={false}
        >
          <ArrowsLeftRightIcon />
        </Button>
      </RailItem>
      <RailItem label={m.nav_plan()} shortcut={shortcuts.plan} side={side} active={planActive}>
        <Button
          variant="quiet"
          size="icon-lg"
          className="max-sm:hidden"
          render={<Link to="/plan" search={keep.plan} />}
          nativeButton={false}
        >
          <CalendarCheckIcon />
        </Button>
      </RailItem>
      <RailItem
        label={m.nav_breakdown()}
        shortcut={shortcuts.breakdown}
        side={side}
        active={Boolean(matchRoute({ to: "/analytics" }))}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          render={<Link to="/analytics" search={keep.month} />}
          nativeButton={false}
        >
          <ChartPieSliceIcon />
        </Button>
      </RailItem>
      <RailItem
        label={m.nav_savings()}
        shortcut={shortcuts.savings}
        side={side}
        active={Boolean(matchRoute({ to: "/savings" }))}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          render={<Link to="/savings" search={keep.savings} />}
          nativeButton={false}
        >
          <PiggyBankIcon />
        </Button>
      </RailItem>
      <RailItem
        label={m.nav_trends()}
        shortcut={shortcuts.trends}
        side={side}
        active={trendsActive}
      >
        <Button
          variant="quiet"
          size="icon-lg"
          className="max-sm:hidden"
          render={<Link to="/trends" search={keep.trends} />}
          nativeButton={false}
        >
          <ChartLineUpIcon />
        </Button>
      </RailItem>
      <Separator className="my-2 max-sm:hidden data-horizontal:w-8" />
      <RailItem label={m.transactions_new()} shortcut={shortcuts.newTransaction} side={side}>
        {/* about to be opened: fetch the editor now if the idle preload has not */}
        <Button
          variant="secondary"
          size="icon-lg"
          className="max-sm:hidden"
          onClick={onNewTransaction}
          onPointerEnter={preloadTransactionEditor}
          onFocus={preloadTransactionEditor}
        >
          <PlusIcon />
        </Button>
      </RailItem>
      <span className="flex-1 max-sm:hidden" />
      <RailItem label={panelLabel} shortcut={shortcuts.togglePanel} side={side}>
        <Button
          variant="quiet"
          size="icon-lg"
          aria-pressed={panelOpen}
          className="max-sm:hidden lg:hidden"
          onClick={onTogglePanel}
        >
          <SidebarSimpleIcon />
        </Button>
      </RailItem>
      <RailItem label={m.palette_title()} shortcut={shortcuts.palette} side={side}>
        {/* about to be opened: fetch the palette's commands now if the idle preload has not */}
        <Button
          variant="quiet"
          size="icon-lg"
          className="max-sm:hidden"
          onClick={onOpenPalette}
          onPointerEnter={preloadCommandPalette}
          onFocus={preloadCommandPalette}
        >
          <CommandIcon />
        </Button>
      </RailItem>
      {/* On a phone sync is in Settings: the bar keeps the screens and the accounts sheet. */}
      <span className="contents max-sm:hidden">
        <SyncButton side={side} />
      </span>
      <RailItem label={m.nav_settings()} side={side} active={settingsActive}>
        <Button
          variant="quiet"
          size="icon-lg"
          className="max-sm:hidden"
          render={<Link to="/settings" search={{ account }} />}
          nativeButton={false}
        >
          <GearSixIcon />
        </Button>
      </RailItem>
      {phone && (
        <MoreSheet
          active={trendsActive || planActive || settingsActive}
          trendsActive={trendsActive}
          planActive={planActive}
          settingsActive={settingsActive}
          onShowAccounts={onTogglePanel}
        />
      )}
    </nav>
  );
}

// More, on a phone only: the bar's fifth item, a sheet from the bottom with what does not fit on
// the bar. Picking a page or the accounts closes it; the accounts open in their own sheet.
function MoreSheet({
  active,
  trendsActive,
  planActive,
  settingsActive,
  onShowAccounts,
}: {
  active: boolean;
  trendsActive: boolean;
  planActive: boolean;
  settingsActive: boolean;
  onShowAccounts: () => void;
}) {
  // Back closes it (lib/navigation.ts, overlays).
  const [open, setOpen] = useOverlay("more");
  const keep = useScreenSearch();
  const { account } = keep.account;
  const close = () => setOpen(false);
  return (
    <>
      <IconContext.Provider value={active ? filled : regular}>
        <Button
          variant="quiet"
          size="icon-lg"
          aria-label={m.nav_more()}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-active={active || undefined}
          className="data-active:bg-selected data-active:text-foreground"
          onClick={() => setOpen(true)}
        >
          <DotsThreeIcon />
        </Button>
      </IconContext.Provider>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-2">
            <SheetTitle>{m.nav_more()}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-1 px-2">
            <MoreItem
              active={planActive}
              render={<Link to="/plan" search={keep.plan} onClick={close} />}
            >
              <CalendarCheckIcon data-icon="inline-start" />
              {m.nav_plan()}
            </MoreItem>
            <MoreItem
              active={trendsActive}
              render={<Link to="/trends" search={keep.trends} onClick={close} />}
            >
              <ChartLineUpIcon data-icon="inline-start" />
              {m.nav_trends()}
            </MoreItem>
            <MoreItem
              onClick={() => {
                close();
                onShowAccounts();
              }}
            >
              <SidebarSimpleIcon data-icon="inline-start" />
              {m.accounts_title()}
            </MoreItem>
            <MoreItem
              active={settingsActive}
              render={<Link to="/settings" search={{ account }} onClick={close} />}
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
        className="w-full justify-start data-active:bg-selected"
        data-active={active || undefined}
        aria-current={active ? "page" : undefined}
        render={render}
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
          className="data-active:bg-selected data-active:text-foreground"
        />
      </IconContext.Provider>
      <TooltipContent side={side}>
        {label}
        {shortcut && <ShortcutKeys keys={caps(shortcut)} />}
      </TooltipContent>
    </Tooltip>
  );
}

// The mark at the top of the rail: a link to the reader's home page with no filters, centred in the
// rail's width and level with the main zone's first line. Shared with the shell's loading frame,
// so the mark stays put when the session opens.
export function RailMark() {
  const home = useSelector(homePage.atom);
  return (
    <div className="flex h-20 items-center max-sm:hidden">
      <Link
        to={home}
        search={{}}
        aria-label={m.nav_home()}
        className="flex h-10 items-center rounded-xl px-2 outline-none"
      >
        <Logo className="h-5" aria-hidden />
      </Link>
    </div>
  );
}
