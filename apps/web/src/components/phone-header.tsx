import { Link } from "@tanstack/react-router";
import { IoSettingsOutline } from "react-icons/io5";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The header of a phone's three main screens (DESIGN.md, Phones): the mark at its start and, on one
// piece of glass at its end, what is done on the screen and then Settings, in the same place on each.
// The bar already names the screen, so its title is for screen readers. From `sm` up the sidebar has both.
//
//   <PageHeader>
//     <PhoneMark />
//     <PageHeaderTitle>…</PageHeaderTitle>
//     <PageHeaderActions>…<SettingsLink /></PageHeaderActions>
//   </PageHeader>

function PhoneMark() {
  return (
    <span
      aria-hidden
      className="material flex size-11 items-center justify-center rounded-full sm:hidden"
    >
      <Logo className="h-6.5" />
    </span>
  );
}

function SettingsLink() {
  return (
    <Button
      variant="ghost"
      size="icon-header"
      className="sm:hidden"
      aria-label={m.nav_settings()}
      role="link"
      nativeButton={false}
      render={<Link to="/settings" />}
    >
      <IoSettingsOutline />
    </Button>
  );
}

export { PhoneMark, SettingsLink };
