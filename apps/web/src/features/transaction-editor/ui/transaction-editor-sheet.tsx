import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";

// The editor as a sheet: 520px from the right, wider than the pane, as it covers the screen
// rather than sharing it and the category list beside its subcategories needs the room; or from
// the bottom on a phone, where the save button is in thumb reach (DESIGN.md, Layout). Always open while mounted; the caller
// unmounts it to close, so Esc and a click outside call `onClose`.
export function TransactionEditorSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  return (
    <Sheet open onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        showCloseButton={false}
        className="gap-0 data-[side=bottom]:max-h-[94dvh] data-[side=bottom]:rounded-t-4xl data-[side=right]:w-full data-[side=right]:sm:max-w-(--spacing-sheet)"
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
