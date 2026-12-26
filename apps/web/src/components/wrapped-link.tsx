import { SparkleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { wrappedSeasonYear } from "#/lib/wrapped-season.ts";
import { m } from "#/shared/i18n/messages.js";

/** The way into Year Wrapped, beside a screen's title; nothing outside its season. */
export function WrappedLink() {
  const today = new Date();
  const year = wrappedSeasonYear(today);
  if (year === undefined) return null;
  return (
    <Button
      variant="secondary"
      render={
        <Link to="/wrapped" search={{ year: year === today.getFullYear() ? undefined : year }} />
      }
      nativeButton={false}
    >
      <SparkleIcon data-icon="inline-start" />
      {m.wrapped_title({ year: String(year) })}
    </Button>
  );
}
