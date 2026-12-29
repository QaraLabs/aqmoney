import { lazy, Suspense } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// ⌘K (DESIGN.md, Components). The dialog is light and ships with the app, so it opens at once;
// its commands (cmdk and every action) are a chunk of their own, fetched when the browser is idle
// after the screen is up or when the pointer or focus reaches the palette's button. Opened before
// the chunk arrives, the dialog shows its frame and a spinner until the commands replace them.

const loadCommands = () => import("./palette-commands.tsx");
const PaletteCommands = lazy(() =>
  loadCommands().then(({ PaletteCommands }) => ({ default: PaletteCommands })),
);

/** Start fetching the palette's commands; safe to call any number of times. */
export function preloadCommandPalette() {
  void loadCommands();
}

export function CommandPalette({
  open,
  onOpenChange,
  panelLabel,
  onTogglePanel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the panel action does now: collapse or expand the panel, or show or hide the sheet. */
  panelLabel: string;
  onTogglePanel: () => void;
}) {
  // The frame of `CommandDialog` (components/ui/command.tsx), which this cannot import without
  // pulling cmdk into the app's first load.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 overflow-hidden rounded-3xl p-0 sm:max-w-xl"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{m.palette_title()}</DialogTitle>
          <DialogDescription>{m.palette_description()}</DialogDescription>
        </DialogHeader>
        <Suspense
          fallback={
            // the height of the commands' search row
            <div className="flex h-16 items-center justify-center text-muted-foreground">
              <Spinner />
            </div>
          }
        >
          <PaletteCommands
            onOpenChange={onOpenChange}
            panelLabel={panelLabel}
            onTogglePanel={onTogglePanel}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
