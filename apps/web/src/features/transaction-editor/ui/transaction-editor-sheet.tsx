import { cn } from "cn";

import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";

// The editor as a sheet: 520px from the right, wider than the pane, as it covers the screen
// rather than sharing it and the category list beside its subcategories needs the room; or from
// the bottom on a phone (DESIGN.md, Layout), where a transaction takes the whole screen. Always open while mounted; the caller
// unmounts it to close, so Esc and a click outside call `onClose`.
export function TransactionEditorSheet({
  onClose,
  fullScreen = false,
  children,
}: {
  onClose: () => void;
  /** On a phone, the whole screen rather than a sheet that ends short of its top. */
  fullScreen?: boolean;
  children: React.ReactNode;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  return (
    <Sheet open onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-(--spacing-sheet)",
          fullScreen
            ? "data-[side=bottom]:h-dvh data-[side=bottom]:border-0 data-[side=bottom]:bg-card data-[side=bottom]:pt-[env(safe-area-inset-top)]"
            : "data-[side=bottom]:max-h-[94dvh] data-[side=bottom]:rounded-t-4xl",
        )}
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
