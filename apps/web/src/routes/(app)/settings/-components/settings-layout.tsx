import { Link, Outlet, useLocation, useSearch } from "@tanstack/react-router";
import { cn } from "cn";

import { PageBack } from "#/components/page-back.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { SETTINGS_ROUTES } from "../-lib/sections.ts";
import { SettingsNav } from "./settings-nav.tsx";

// The list of sections beside the open one, at a width a row reads at. Where both do not fit (a
// phone, or the accounts kept beside a small window) the list comes first and a section opens
// over it, with Back in its title: the container decides, not the screen.
export function SettingsLayout() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const search = useSearch({ strict: false });
  const chosen =
    SETTINGS_ROUTES.find((id) => pathname.startsWith(`/settings/${id}`)) ?? search.section;
  return (
    <Page className="@container">
      <PageHeader className={cn(chosen && "@max-2xl:hidden")}>
        <PageBack render={<Link to="/transactions" />} />
        <PageHeaderTitle>{m.nav_settings()}</PageHeaderTitle>
      </PageHeader>
      <div className="flex flex-1 items-stretch gap-12">
        <SettingsNav open={chosen ?? "appearance"} chosen={chosen !== undefined} />
        <div className={cn("flex min-w-0 flex-1 flex-col", !chosen && "@max-2xl:hidden")}>
          <Outlet />
        </div>
      </div>
    </Page>
  );
}
