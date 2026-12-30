import { useRouter } from "@tanstack/react-router";
import { IoArrowBack } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { readEntry, stepsOut } from "#/lib/navigation.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * The arrow at the head of a phone's screen that is not on its bar, back to the one it was opened
 * from. A screen opened by its address, or one the reader has moved about in since, goes to its
 * parent, the link in `render`.
 */
export function PageBack({ render }: { render: React.ReactElement }) {
  const { history } = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon-header"
      className="-ml-3 sm:hidden"
      aria-label={m.nav_back()}
      role="link"
      nativeButton={false}
      render={render}
      onClick={(event) => {
        const { href, state } = history.location;
        if (
          !(event.metaKey || event.ctrlKey || event.shiftKey) &&
          stepsOut({ href, entry: readEntry(state) })
        ) {
          event.preventDefault();
          history.back();
        }
      }}
    >
      <IoArrowBack />
    </Button>
  );
}
