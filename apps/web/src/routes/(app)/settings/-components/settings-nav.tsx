import {
  IoBrowsers,
  IoCash,
  IoChevronForward,
  IoColorPalette,
  IoDownload,
  IoFlask,
  IoInformationCircle,
  IoKeypad,
  IoLockClosed,
  IoPerson,
  IoPricetag,
  IoStorefront,
  IoSync,
} from "react-icons/io5";
import { Link, useSearch } from "@tanstack/react-router";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { useShortcutsShown } from "#/lib/shortcuts.ts";
import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { IconType } from "react-icons";

import { SETTINGS_ROUTES } from "../-lib/sections.ts";
import type { SettingsSection } from "../-lib/sections.ts";

// The list of Settings' sections. Beside the open section where there is room; narrower, it is the
// first screen of Settings, each group a card in the glass look, and a section opens over it.

export const sectionTitle: Record<SettingsSection, () => string> = {
  appearance: m.settings_appearance,
  layout: m.setup_group_layout,
  keyboard: m.settings_keyboard,
  money: m.settings_zenmoney,
  categories: m.categories_title,
  payees: m.payees_title,
  sync: m.settings_sync,
  files: m.settings_section_files,
  security: m.settings_security,
  account: m.settings_account,
  labs: m.settings_labs,
  about: m.settings_about,
};

const icons = {
  appearance: IoColorPalette,
  layout: IoBrowsers,
  keyboard: IoKeypad,
  money: IoCash,
  categories: IoPricetag,
  payees: IoStorefront,
  sync: IoSync,
  files: IoDownload,
  security: IoLockClosed,
  account: IoPerson,
  labs: IoFlask,
  about: IoInformationCircle,
} satisfies Record<SettingsSection, IconType>;

const isRoute = (id: SettingsSection): id is (typeof SETTINGS_ROUTES)[number] =>
  SETTINGS_ROUTES.some((route) => route === id);

export function SettingsNav({
  open,
  chosen,
}: {
  open: SettingsSection;
  /** A section is in the URL: where there is no room for both, it replaces this list. */
  chosen: boolean;
}) {
  const { accounts } = useSearch({ strict: false });
  const shortcuts = useShortcutsShown();
  // the demo keeps nothing here, so there is nothing to lock
  const demo = useSession() === "demo";
  const groups: Array<{ title: string; sections: Array<SettingsSection> }> = [
    {
      title: m.settings_group_app(),
      sections: ["appearance", "layout", ...(shortcuts ? (["keyboard"] as const) : []), "labs"],
    },
    {
      title: m.settings_group_money(),
      sections: ["money", "categories", "payees"],
    },
    {
      title: m.settings_section_data(),
      sections: ["sync", "files", ...(demo ? [] : (["security"] as const)), "account", "about"],
    },
  ];
  return (
    <nav
      aria-label={m.settings_sections()}
      className={cn(
        "flex w-full shrink-0 flex-col gap-4 max-sm:gap-6 sm:@max-2xl:-mx-3 sm:@max-2xl:w-[calc(100%+--spacing(6))] @2xl:sticky @2xl:top-0 @2xl:-ml-3 @2xl:w-56 @2xl:self-start",
        chosen && "@max-2xl:hidden",
      )}
    >
      {groups.map(({ title, sections }) => (
        <div key={title} className="flex flex-col gap-0.5">
          <span className="px-3 py-1.5 type-label text-muted-foreground max-sm:px-4 max-sm:font-normal">
            {title}
          </span>
          <div className="flex flex-col gap-0.5 glass:@max-2xl:gap-0 glass:@max-2xl:card-lines glass:@max-2xl:[--line-from:--spacing(13)]">
            {sections.map((id) => {
              const Icon = icons[id];
              return (
                <Button
                  key={id}
                  variant="quiet"
                  // narrow, nothing is open yet, so nothing is marked
                  className="w-full justify-start gap-3 max-sm:text-foreground @2xl:data-active:bg-surface-raised @2xl:data-active:text-foreground glass:@max-2xl:h-12.5 glass:@max-2xl:rounded-none glass:@max-2xl:border-0 glass:@max-2xl:px-4 glass:@max-2xl:type-body"
                  data-active={id === open || undefined}
                  aria-current={chosen && id === open ? "page" : undefined}
                  nativeButton={false}
                  render={
                    isRoute(id) ? (
                      <Link to={`/settings/${id}`} search={{ accounts }} />
                    ) : (
                      <Link to="/settings" search={{ accounts, section: id }} />
                    )
                  }
                >
                  <Icon data-icon="inline-start" className="size-5" />
                  <span className="truncate">{sectionTitle[id]()}</span>
                  <IoChevronForward
                    data-icon="inline-end"
                    className="ml-auto text-faint @2xl:hidden"
                  />
                </Button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
