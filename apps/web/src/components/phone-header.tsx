import { Link } from "@tanstack/react-router";
import { IoSettingsOutline } from "react-icons/io5";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The header of a phone's three main screens (DESIGN.md, Phones): the mark at its start and Settings at
// its end, in the same place on each. The bar already names the screen, so its title is for screen
// readers. From `sm` up the sidebar has both.
//
//   <PageHeader>
//     <PhoneMark />
//     <PageHeaderTitle>…</PageHeaderTitle>
//     <SettingsLink />
//   </PageHeader>

function PhoneMark() {
  return <Logo className="mr-2 h-7 sm:hidden" aria-hidden />;
}

function SettingsLink() {
  return (
    <Button
      variant="ghost"
      size="icon-header"
      className="-mr-2.5 sm:hidden"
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
