import { IoChevronBack } from "react-icons/io5";
import { Link, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import { useId } from "react";

import { PageBack } from "#/components/page-back.tsx";
import { stayingHeader } from "#/components/page.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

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
    <section
      aria-labelledby={titleId}
      className="flex w-full max-w-2xl min-w-0 flex-col gap-10 max-sm:gap-8"
    >
      <header
        className={cn(
          "-mb-4 flex min-h-control flex-wrap items-center gap-x-1 gap-y-2 sm:@max-2xl:pt-10",
          stayingHeader,
          // beside the list it is the page's header that stays
          "glass:@2xl:static glass:@2xl:mx-0 glass:@2xl:p-0 glass:@2xl:before:hidden",
        )}
      >
        <PageBack render={<Link to="/settings" search={{ accounts }} />} />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="quiet"
                size="icon"
                className="max-sm:hidden @2xl:hidden"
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
          className="mr-auto min-w-0 truncate max-sm:col-start-2 max-sm:mr-0 max-sm:type-title sm:@max-2xl:type-page @2xl:type-headline @2xl:[--headline-fit:20px]"
        >
          {sectionTitle[id]()}
        </h2>
        {actions && <div className="max-sm:col-start-3 max-sm:justify-self-end">{actions}</div>}
      </header>
      {children}
    </section>
  );
}
