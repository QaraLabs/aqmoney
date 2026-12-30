import {
  IoBrowsers,
  IoBusiness,
  IoCash,
  IoChevronForward,
  IoColorPalette,
  IoDownload,
  IoFlask,
  IoKeypad,
  IoPerson,
  IoPricetag,
  IoStorefront,
  IoSync,
} from "react-icons/io5";
import { Link, useSearch } from "@tanstack/react-router";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { useShortcutsShown } from "#/lib/shortcuts.ts";
import { useSession } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";
import type { IconType } from "react-icons";

import { SETTINGS_ROUTES } from "../-lib/sections.ts";
import type { SettingsSection } from "../-lib/sections.ts";

// The list of Settings' sections. Beside the open section where there is room; narrower, it is the
// first screen of Settings and a section opens over it.

export const sectionTitle: Record<SettingsSection, () => string> = {
  appearance: m.settings_appearance,
  layout: m.setup_group_layout,
  keyboard: m.settings_keyboard,
  money: m.settings_zenmoney,
  categories: m.categories_title,
  payees: m.payees_title,
  banks: m.banks_title,
  sync: m.settings_sync,
  files: m.settings_section_files,
  account: m.settings_account,
  labs: m.settings_labs,
};

const icons = {
  appearance: IoColorPalette,
  layout: IoBrowsers,
  keyboard: IoKeypad,
  money: IoCash,
  categories: IoPricetag,
  payees: IoStorefront,
  banks: IoBusiness,
  sync: IoSync,
  files: IoDownload,
  account: IoPerson,
  labs: IoFlask,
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
  const demo = useSession() === "demo";
  const shortcuts = useShortcutsShown();
  const groups: Array<{ title: string; sections: Array<SettingsSection> }> = [
    {
      title: m.settings_group_app(),
      sections: ["appearance", "layout", ...(shortcuts ? (["keyboard"] as const) : []), "labs"],
    },
    {
      title: m.settings_group_money(),
      sections: ["money", "categories", "payees", ...(demo ? [] : (["banks"] as const))],
    },
    { title: m.settings_section_data(), sections: ["sync", "files", "account"] },
  ];
  return (
    <nav
      aria-label={m.settings_sections()}
      className={cn(
        "flex w-full shrink-0 flex-col gap-4 max-sm:gap-0 @max-2xl:-mx-3 @max-2xl:w-[calc(100%+--spacing(6))] @2xl:sticky @2xl:top-0 @2xl:-ml-3 @2xl:w-56 @2xl:self-start",
        chosen && "@max-2xl:hidden",
      )}
    >
      {groups.map(({ title, sections }) => (
        <div
          key={title}
          className="flex flex-col gap-0.5 max-sm:-mx-1 max-sm:border-t-8 max-sm:border-surface-raised max-sm:px-1 max-sm:py-3"
        >
          <span className="px-3 py-1.5 type-label text-muted-foreground">{title}</span>
          {sections.map((id) => {
            const Icon = icons[id];
            return (
              <Button
                key={id}
                variant="quiet"
                // narrow, nothing is open yet, so nothing is marked
                className="w-full justify-start gap-3 max-sm:h-12 max-sm:text-foreground @2xl:data-active:bg-surface-raised @2xl:data-active:text-foreground"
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
      ))}
    </nav>
  );
}
