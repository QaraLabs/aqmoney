import { useAppNameToggle } from "#/hooks/use-app-name-toggle.ts";
import { m } from "#/shared/i18n/messages.js";

export function AppVersion() {
  const { name, enabled, tap } = useAppNameToggle();
  return (
    <button
      type="button"
      className="mr-auto min-h-10 touch-manipulation text-start text-muted-foreground select-none"
      aria-pressed={enabled}
      onClick={tap}
    >
      {enabled && `${name} · `}
      {m.settings_version({ version: import.meta.env.APP_VERSION })}
    </button>
  );
}
