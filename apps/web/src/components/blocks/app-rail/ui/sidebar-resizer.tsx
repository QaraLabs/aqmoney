import { SIDEBAR_WIDTH } from "@aqmoney/core/lib/layout.ts";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { useLayoutEffect, useRef } from "react";

import { sidebarWidth } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** An arrow key's step, as a column of the transactions table takes. */
const STEP = 16;

/** The width the sidebar is drawn at, which a narrow window keeps under the stored one. */
const drawnWidth = (handle: HTMLElement | null) =>
  handle?.parentElement?.offsetWidth ?? sidebarWidth.atom.get();

function resizeTo(width: number) {
  // the same 30% as `--spacing-sidebar`, so the edge never lags behind what is stored
  const max = Math.min(SIDEBAR_WIDTH.max, Math.floor(window.innerWidth * 0.3));
  sidebarWidth.set(Math.round(Math.max(SIDEBAR_WIDTH.min, Math.min(max, width))));
}

/** The open sidebar's right edge: drag it, or focus it and use the arrows; a double-click resets. */
export function SidebarResizer() {
  const width = useSelector(sidebarWidth.atom);
  const handle = useRef<HTMLDivElement>(null);
  // from the pointer to the sidebar's edge, so the edge does not jump to the pointer when grabbed
  const grip = useRef(0);

  // on the root, where `bootScript` puts it for the skeleton
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
  }, [width]);

  const resizeBy = (delta: number) => resizeTo(drawnWidth(handle.current) + delta);
  useHotkey("ArrowLeft", () => resizeBy(-STEP), { target: handle });
  useHotkey("ArrowRight", () => resizeBy(STEP), { target: handle });

  return (
    <div
      ref={handle}
      role="separator"
      aria-orientation="vertical"
      aria-label={m.sidebar_resize()}
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_WIDTH.min}
      aria-valuemax={SIDEBAR_WIDTH.max}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        // no text selection while dragging
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        grip.current = drawnWidth(event.currentTarget) - event.clientX;
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          resizeTo(event.clientX + grip.current);
        }
      }}
      onDoubleClick={() => sidebarWidth.set(SIDEBAR_WIDTH.initial)}
      className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1/2 glass:after:inset-y-8 after:w-0.5 after:-translate-x-1/2 after:bg-faint after:opacity-0 after:transition-opacity after:duration-150 hover:after:opacity-100 focus-visible:after:bg-ring focus-visible:after:opacity-100 active:after:opacity-100 motion-reduce:after:transition-none"
    />
  );
}
