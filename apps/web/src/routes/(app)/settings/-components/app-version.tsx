import { Logo } from "#/components/logo.tsx";
import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export function AppVersion() {
  const { name, enabled, tap } = useAppNameToggle();
  return (
    <button
      type="button"
      className="mr-auto flex min-h-10 touch-manipulation items-center gap-1.5 text-start text-muted-foreground select-none"
      aria-pressed={enabled}
      onClick={tap}
    >
      {enabled && <Logo inverted className="h-4" aria-hidden />}
      <span>
        {enabled && `${name} · `}
        {m.settings_version({ version: import.meta.env.APP_VERSION })}
      </span>
    </button>
  );
}
