import { SparkleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { m } from "#/shared/i18n/messages.js";

/** The year worth looking back on: this one, or in January the one that has just ended. */
const wrappedYear = (today: Date): number =>
  today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();

/** December and January: the end of the year, when looking back on it makes sense. */
const isSeason = (today: Date): boolean => [11, 0].includes(today.getMonth());

/** The way into Year Wrapped, beside a screen's title; nothing outside its season. */
export function WrappedLink() {
  const today = new Date();
  if (!isSeason(today)) return null;
  const year = wrappedYear(today);
  return (
    <Button
      variant="outline"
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
