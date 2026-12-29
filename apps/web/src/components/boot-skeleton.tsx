import { cn } from "cn";

import { Logo } from "#/components/logo.tsx";
import { Page, PageHeader } from "#/components/page.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// What shows before a screen can: in the prerendered page before any script runs, and while the
// session state is read from this device. Never the wrong screen, only quiet placeholders.

const LINKS = ["w-20", "w-28", "w-20", "w-16", "w-24", "w-20"];
const ACCOUNTS = ["w-28", "w-20", "w-32", "w-24", "w-28"];

// The sidebar's links, and its accounts, which it has at 1024px unless it was left folded.
function SidebarSkeleton() {
  return (
    <div className="flex w-rail shrink-0 flex-col gap-4 p-3 max-sm:hidden max-lg:items-center lg:not-in-data-boot-folded:w-sidebar lg:in-data-boot-folded:items-center">
      {/* The rail's mark (RailMark) in its place, without the rail's code: the prerendered page
          and the connect screen never need that. */}
      <div className="flex h-10 shrink-0 items-center gap-6 px-3">
        <Skeleton className="size-5 shrink-0 max-lg:hidden" />
        <Logo className="h-5 lg:in-data-boot-folded:hidden" aria-hidden />
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        {LINKS.map((width, link) => (
          <div key={link} className="flex h-10 items-center gap-3 px-3">
            <Skeleton className="size-5 shrink-0" />
            <Skeleton className={cn("h-4 max-lg:hidden lg:in-data-boot-folded:hidden", width)} />
          </div>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pt-2 in-data-boot-alone:invisible max-lg:hidden lg:in-data-boot-folded:hidden">
        <div className="flex h-10 items-center justify-between">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-20" />
        </div>
        {ACCOUNTS.map((width, account) => (
          <div key={account} className="flex h-9 shrink-0 items-center gap-3">
            <Skeleton className="size-5 shrink-0 rounded-full" />
            <Skeleton className={cn("mr-auto h-4", width)} />
            <Skeleton className="h-4 w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PhoneBarSkeleton() {
  return (
    <div className="order-last flex shrink-0 items-center border-t border-outline bg-surface-raised px-1 pb-[env(safe-area-inset-bottom)] sm:hidden">
      {[0, 1, 2, 3, 4].map((item) => (
        <div key={item} className="flex h-16 flex-1 flex-col items-center justify-center gap-2">
          {item === 2 ? (
            <Skeleton className="size-14 rounded-full" />
          ) : (
            <>
              <Skeleton className="size-5" />
              <Skeleton className="h-2.5 w-10" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// Settings: its sections, and beside them, where both fit, the fields of the open one.
function SettingsSkeleton() {
  return (
    <div className="hidden gap-12 in-data-[boot-page=settings]:flex">
      <div className="flex w-full flex-col @2xl/page:w-56">
        {["w-24", "w-16", "w-20", "w-28", "w-24", "w-16", "w-20", "w-24"].map((width, section) => (
          <div key={section} className="flex h-control items-center gap-3">
            <Skeleton className="size-5 shrink-0" />
            <Skeleton className={cn("h-4", width)} />
          </div>
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-4 @max-2xl/page:hidden">
        <Skeleton className="h-5 w-28" />
        {["w-40", "w-28", "w-48", "w-36"].map((width, field) => (
          <div key={field} className="flex h-control items-center justify-between">
            <Skeleton className={cn("h-4", width)} />
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The app before a page can show: the shell's own layout at every width, then a page's title and
 * rows. `bootScript` marks <html> with the page and the sidebar's state, so the prerendered
 * page has the right one from its first paint.
 */
export function ShellSkeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="app-shell"
      className={cn("flex h-dvh overflow-hidden bg-background max-sm:flex-col", className)}
      aria-busy
      aria-label={m.status_loading()}
      // prerendered in English; in another language the label differs until the app replaces it
      suppressHydrationWarning
      {...props}
    >
      <SidebarSkeleton />
      <PhoneBarSkeleton />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col max-sm:bg-surface-raised max-sm:pt-[env(safe-area-inset-top)] sm:py-2 sm:pr-2">
        <Page>
          <PageHeader>
            <div className="flex min-h-control items-center">
              <Skeleton className="h-7 w-44" />
            </div>
          </PageHeader>
          <SettingsSkeleton />
          <div className="in-data-[boot-page=settings]:hidden">
            <RowsSkeleton count={9} described />
          </div>
        </Page>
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
