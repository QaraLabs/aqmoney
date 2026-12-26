import {
  ArrowsClockwiseIcon,
  BankIcon,
  CaretRightIcon,
  CoinsIcon,
  DownloadSimpleIcon,
  KeyboardIcon,
  LayoutIcon,
  PaletteIcon,
  StorefrontIcon,
  TagIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { Link, useSearch } from "@tanstack/react-router";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { useSession } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SettingsSection } from "../-lib/sections.ts";

// The list of Settings' sections, with the three screens of their own (categories, payees, banks)
// among them. Beside the open section where there is room; narrower, it is the first screen of
// Settings and a section opens over it.

export const sectionTitle: Record<SettingsSection, () => string> = {
  appearance: m.settings_appearance,
  layout: m.setup_group_layout,
  keyboard: m.settings_keyboard,
  money: m.settings_zenmoney,
  sync: m.settings_sync,
  files: m.settings_section_files,
  account: m.settings_account,
};

const icons = {
  appearance: PaletteIcon,
  layout: LayoutIcon,
  keyboard: KeyboardIcon,
  money: CoinsIcon,
  sync: ArrowsClockwiseIcon,
  files: DownloadSimpleIcon,
  account: UserIcon,
} satisfies Record<SettingsSection, unknown>;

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
  const section = (id: SettingsSection) => ({
    id,
    label: sectionTitle[id](),
    icon: icons[id],
    link: <Link to="/settings" search={{ accounts, section: id }} />,
    page: false,
  });
  const groups = [
    {
      title: m.settings_group_app(),
      items: [section("appearance"), section("layout"), section("keyboard")],
    },
    {
      title: m.settings_group_money(),
      items: [
        section("money"),
        {
          id: "categories",
          label: m.categories_title(),
          icon: TagIcon,
          link: <Link to="/settings/categories" search={{ accounts }} />,
          page: true,
        },
        {
          id: "payees",
          label: m.payees_title(),
          icon: StorefrontIcon,
          link: <Link to="/settings/payees" search={{ accounts }} />,
          page: true,
        },
        ...(demo
          ? []
          : [
              {
                id: "banks",
                label: m.banks_title(),
                icon: BankIcon,
                link: <Link to="/settings/banks" search={{ accounts }} />,
                page: true,
              },
            ]),
      ],
    },
    {
      title: m.settings_section_data(),
      items: [section("sync"), section("files"), section("account")],
    },
  ];
  return (
    <nav
      aria-label={m.settings_sections()}
      className={cn(
        "flex w-full shrink-0 flex-col gap-4 @max-2xl:-mx-3 @max-2xl:w-[calc(100%+--spacing(6))] @2xl:sticky @2xl:top-0 @2xl:-ml-3 @2xl:w-56 @2xl:self-start",
        chosen && "@max-2xl:hidden",
      )}
    >
      {groups.map(({ title, items }) => (
        <div key={title} className="flex flex-col gap-0.5">
          <span className="px-3 py-1.5 type-label text-muted-foreground">{title}</span>
          {items.map(({ id, label, icon: Icon, link, page }) => (
            <Button
              key={id}
              variant="quiet"
              // narrow, nothing is open yet, so nothing is marked
              className="w-full justify-start gap-3 @2xl:data-active:bg-surface-raised @2xl:data-active:text-foreground"
              data-active={id === open || undefined}
              aria-current={chosen && id === open ? "page" : undefined}
              nativeButton={false}
              render={link}
            >
              <Icon data-icon="inline-start" className="size-5" />
              <span className="truncate">{label}</span>
              <CaretRightIcon
                data-icon="inline-end"
                className={cn("ml-auto text-faint", !page && "@2xl:hidden")}
              />
            </Button>
          ))}
        </div>
      ))}
    </nav>
  );
}
