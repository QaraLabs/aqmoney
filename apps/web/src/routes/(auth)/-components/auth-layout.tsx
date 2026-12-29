import { Logo } from "#/components/logo.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The page background with the language and theme menus in the top corner and one narrow column
// in the middle: the mark, then the screen. The mark leads back to the landing page, a full page
// load since the worker renders it. The design system page is public by URL only; the app does not
// link to it.
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background px-4 pt-4 pb-10 sm:px-6">
      <header className="flex justify-end gap-1">
        <LanguageSwitcher variant="menu" />
        <ThemeSwitcher variant="menu" />
      </header>
      {/* Raised a little above the centre, where a centred form reads as balanced. */}
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pt-10 pb-[8vh]">
        <a href="/" className="self-start rounded-md">
          <Logo className="h-9" aria-label={m.app_name()} />
        </a>
        {children}
      </main>
    </div>
  );
}
