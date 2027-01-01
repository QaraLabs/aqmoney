import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { IoClose } from "react-icons/io5";

// From the side on a wide screen. On a phone, `side="bottom"`, it is pulled down to close, as the system's own.
function Sheet({ ...props }: Omit<Drawer.Root.Props, "handle">) {
  const Root = usePhone() ? Drawer.Root : SheetPrimitive.Root;
  return <Root data-slot="sheet" {...props} />;
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-scrim transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: React.ComponentProps<"div"> &
  Pick<SheetPrimitive.Popup.Props, "initialFocus" | "finalFocus"> & {
    side?: "top" | "right" | "bottom" | "left";
    showCloseButton?: boolean;
  }) {
  const pulled = usePhone() && side === "bottom";
  const Popup = pulled ? Drawer.Popup : SheetPrimitive.Popup;
  const popup = (
    <Popup
      data-slot="sheet-content"
      data-side={side}
      className={cn(
        "fixed z-50 flex flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:max-h-[92dvh] data-[side=bottom]:rounded-t-2xl data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
        // a card of its own, clear of the window's edges: in full material where it covers a part of a wide screen
        "glass:sheet-ground glass:bg-(--sheet) glass:data-[side=bottom]:rounded-t-[2.375rem] glass:sm:material glass:sm:material-thick glass:sm:rounded-panel glass:sm:border-0 glass:sm:data-[side=left]:inset-y-2 glass:sm:data-[side=left]:left-2 glass:sm:data-[side=left]:h-auto glass:sm:data-[side=right]:inset-y-2 glass:sm:data-[side=right]:right-2 glass:sm:data-[side=right]:h-auto",
        pulled &&
          "translate-y-(--drawer-swipe-movement-y) duration-350 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:translate-y-full! data-ending-style:opacity-100 data-starting-style:translate-y-full! data-starting-style:opacity-100 data-swiping:transition-none motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <SheetPrimitive.Close
          data-slot="sheet-close"
          render={<Button variant="close" className="absolute top-4 right-4" size="icon-sm" />}
        >
          <IoClose />
          <span className="sr-only">{m.close()}</span>
        </SheetPrimitive.Close>
      )}
    </Popup>
  );
  return (
    <SheetPortal>
      {pulled ? (
        <>
          <Drawer.Backdrop className="fixed inset-0 z-50 bg-scrim opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-350 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:transition-none" />
          <Drawer.Viewport className="fixed inset-0 z-50">{popup}</Drawer.Viewport>
        </>
      ) : (
        <>
          <SheetOverlay />
          {popup}
        </>
      )}
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        "flex flex-col gap-1.5 p-6 max-sm:min-h-16.5 max-sm:justify-center max-sm:px-16 max-sm:py-4 max-sm:text-center",
        className,
      )}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-6", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-heading type-title text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
