import { IoChevronBack } from "react-icons/io5";
import { Link, useSearch } from "@tanstack/react-router";
import { useId } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { m } from "#/shared/i18n/messages.js";

import type { SettingsSection as Section } from "../-lib/sections.ts";
import { sectionTitle } from "./settings-nav.tsx";

// An open section of Settings: its title with what acts on all of it, over its groups (`Card`s).
// Beside the list the title is a step above the groups' own; where the section has replaced the
// list it is the page's title, after a link back to Settings.
export function SettingsSection({
  id,
  actions,
  children,
}: {
  id: Section;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { accounts } = useSearch({ strict: false });
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex w-full max-w-2xl min-w-0 flex-col gap-10">
      <header className="-mb-4 flex min-h-control flex-wrap items-center gap-x-4 gap-y-2 @max-2xl:pt-10 @max-2xl:max-sm:pt-3">
        <div className="mr-auto flex min-w-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="quiet"
                  size="icon"
                  className="@2xl:hidden"
                  aria-label={m.settings_back()}
                  nativeButton={false}
                  render={<Link to="/settings" search={{ accounts }} />}
                />
              }
            >
              <IoChevronBack />
            </TooltipTrigger>
            <TooltipContent>{m.settings_back()}</TooltipContent>
          </Tooltip>
          <h2
            id={titleId}
            className="truncate @max-2xl:type-page @2xl:type-headline @2xl:[--headline-fit:20px]"
          >
            {sectionTitle[id]()}
          </h2>
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}
