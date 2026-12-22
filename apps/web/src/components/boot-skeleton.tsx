import { cn } from "cn";

import { Logo } from "#/components/logo.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "#/shared/i18n/messages.js";

// What shows before a screen can: in the prerendered page before any script runs, and while the
// session state is read from this device. Never the wrong screen, only quiet placeholders.

/**
 * The frame of the app shell. It follows the shell's layout at every width: a sidebar, a
 * rail of icons, or on a phone a bar along the bottom.
 */
export function ShellSkeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="app-shell"
      className={cn("flex h-dvh bg-background max-sm:flex-col", className)}
      aria-busy
      aria-label={m.status_loading()}
      // prerendered in English; in another language the label differs until the app replaces it
      suppressHydrationWarning
      {...props}
    >
      <div className="flex shrink-0 items-center gap-2 max-sm:order-last max-sm:h-16 max-sm:justify-around sm:w-rail sm:flex-col sm:pb-4 lg:w-sidebar lg:items-start lg:px-3">
        {/* The rail's mark (RailMark) in its place, without the rail's code: the prerendered
            page and the connect screen never need that. */}
        <div className="flex h-20 items-center max-sm:hidden lg:pl-1">
          <Logo className="mx-2 h-5" aria-hidden />
        </div>
        <Skeleton className="size-12 rounded-4xl lg:h-control lg:w-full" />
        <Skeleton className="size-12 rounded-4xl lg:h-control lg:w-full" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-3 py-3 pr-3 max-sm:gap-2 max-sm:px-2 max-sm:pt-2 max-sm:pb-2">
        <div className="hidden w-panel shrink-0 rounded-2xl bg-surface xl:block" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Skeleton className="mx-6 mt-5 h-8 w-44" />
          <div className="flex-1 rounded-2xl bg-surface" />
        </div>
      </div>
    </div>
  );
}

/** The connect screen's mark, alone in the middle of the page. */
export function AuthSkeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex min-h-dvh items-center justify-center bg-background", className)}
      aria-busy
      aria-label={m.status_loading()}
      suppressHydrationWarning
      {...props}
    >
      <Logo className="h-8" aria-hidden />
    </div>
  );
}

/**
 * Both skeletons in the prerendered page; `data-boot` on <html>, set by `bootScript` before the
 * first paint, shows the one this reader will most likely get.
 */
export function BootSkeleton() {
  return (
    <>
      <ShellSkeleton className="hidden in-data-[boot=app]:flex" />
      <AuthSkeleton className="hidden in-data-[boot=connect]:flex" />
    </>
  );
}
