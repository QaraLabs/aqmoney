import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import type { LayoutParts } from "#/components/layout-parts.ts";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { panelEverywhere } from "@aqmoney/core/lib/device-preferences.ts";
import { isElement } from "#/lib/dom.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** The page has a menu of its own there (a transaction's), or the browser's is needed to paste. */
const ownMenu = (event: { target: EventTarget; currentTarget: Element }) =>
  isElement(event.target) &&
  (event.target.closest("[data-slot=context-menu-trigger]") !== event.currentTarget ||
    event.target.closest("input, textarea") !== null);

/**
 * The menu on a right-click anywhere in `children` (press and hold on a touch screen): the area's
 * parts to tick, which it stays open for, then its order and the way back to the default.
 */
export function LayoutMenu({
  title,
  layout: { parts, changed, reset },
  accounts = false,
  onArrange,
  className,
  children,
}: {
  title: string;
  layout: LayoutParts;
  /** Also offers keeping the accounts panel beside every page. */
  accounts?: boolean;
  /** Opens the window that changes the order, for an area that has one. */
  onArrange?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  // narrower, the panel is a sheet and stays beside nothing
  const beside = useMediaQuery("(min-width: 1024px)");
  const everywhere = useSelector(panelEverywhere.atom);
  return (
    <ContextMenu>
      <ContextMenuTrigger
        className={cn("select-auto", className)}
        onContextMenu={(event) => {
          if (ownMenu(event)) {
            event.preventBaseUIHandler();
          }
        }}
        onTouchStart={(event) => {
          if (ownMenu(event)) {
            event.preventBaseUIHandler();
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        <ContextMenuGroup>
          <ContextMenuLabel>{title}</ContextMenuLabel>
          {parts.map(({ id, label, shown, show }) => (
            <ContextMenuCheckboxItem
              key={id}
              checked={shown}
              closeOnClick={false}
              onCheckedChange={show}
            >
              {label}
            </ContextMenuCheckboxItem>
          ))}
        </ContextMenuGroup>
        {accounts && beside && (
          <>
            <ContextMenuSeparator />
            <ContextMenuCheckboxItem
              checked={everywhere}
              closeOnClick={false}
              onCheckedChange={(on) => panelEverywhere.set(on)}
            >
              {m.layout_accounts_everywhere()}
            </ContextMenuCheckboxItem>
          </>
        )}
        <ContextMenuSeparator />
        {onArrange && (
          <ContextMenuItem onClick={onArrange}>{m.layout_change_order()}</ContextMenuItem>
        )}
        <ContextMenuItem disabled={!changed} onClick={reset}>
          {m.layout_reset()}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
