import { CaretLeftIcon } from "@phosphor-icons/react";
import { Link, useSearch } from "@tanstack/react-router";

import { PageHeaderTitle } from "#/components/page.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { m } from "#/shared/i18n/messages.js";

// The title of a screen reached from Settings (Categories, Payees), after a link back to Settings.
// The link keeps the account filter, as the rail's does.
export function SubpageTitle({ children }: { children: React.ReactNode }) {
  const { accounts } = useSearch({ strict: false });
  return (
    <div className="mr-auto flex min-w-0 items-center gap-1">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="quiet"
              size="icon"
              aria-label={m.settings_back()}
              nativeButton={false}
              render={<Link to="/settings" search={{ accounts }} />}
            />
          }
        >
          <CaretLeftIcon />
        </TooltipTrigger>
        <TooltipContent>{m.settings_back()}</TooltipContent>
      </Tooltip>
      <PageHeaderTitle className="mr-0 min-w-0">
        <span className="truncate">{children}</span>
      </PageHeaderTitle>
    </div>
  );
}
