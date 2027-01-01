import { IoClose } from "react-icons/io5";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { Sheet, SheetContent, SheetTitle } from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// An editor for one record of a list (a category, a payee) as a sheet from the right, the pane's
// 420px wide; on a phone from the bottom. It is always open while mounted; the caller keeps
// whether it is open in the URL and unmounts it to close, so Esc, a click outside and its × all
// call `onClose`, which steps back through history (DESIGN.md, Navigation and history).
//
//   <EditorSheet onClose={close}>
//     <form>
//       <EditorSheetHeader onClose={close}>Edit category</EditorSheetHeader>
//       <EditorSheetBody>…fields…</EditorSheetBody>
//       <EditorSheetFooter>…Delete… …Save…</EditorSheetFooter>
//     </form>
//   </EditorSheet>

function EditorSheet({
  onClose,
  className,
  children,
  ...props
}: { onClose: () => void } & React.ComponentProps<typeof SheetContent>) {
  const phone = usePhone();
  return (
    <Sheet open onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-(--spacing-pane)",
          className,
        )}
        {...props}
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}

// The title, and the × that closes the sheet.
function EditorSheetHeader({
  onClose,
  className,
  children,
  ...props
}: { onClose: () => void } & React.ComponentProps<"div">) {
  return (
    <div
      data-slot="editor-sheet-header"
      className={cn(
        "flex items-center gap-2 px-6 pt-5 pb-3 max-sm:px-4 max-sm:pt-4 max-sm:pl-16",
        className,
      )}
      {...props}
    >
      <SheetTitle className="min-w-0 flex-1 truncate max-sm:text-center">{children}</SheetTitle>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="close"
              size="icon-sm"
              aria-label={m.close()}
              onClick={onClose}
            />
          }
        >
          <IoClose />
        </TooltipTrigger>
        <TooltipContent>{m.close()}</TooltipContent>
      </Tooltip>
    </div>
  );
}

// The fields; the one part that scrolls.
function EditorSheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="editor-sheet-body"
      className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-3 max-sm:px-4", className)}
      {...props}
    />
  );
}

// The actions: destructive and secondary ones first, Save at the end. Clear of a phone's home
// indicator.
function EditorSheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="editor-sheet-footer"
      className={cn(
        "flex flex-wrap items-center gap-2 px-6 pt-3 pb-[max(--spacing(5),env(safe-area-inset-bottom))] max-sm:px-4",
        className,
      )}
      {...props}
    />
  );
}

export { EditorSheet, EditorSheetBody, EditorSheetFooter, EditorSheetHeader };
