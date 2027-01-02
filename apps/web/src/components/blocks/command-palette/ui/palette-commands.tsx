import {
  IoAdd,
  IoDesktop,
  IoEye,
  IoEyeOff,
  IoKey,
  IoLanguage,
  IoLockClosed,
  IoLogOut,
  IoMoon,
  IoPricetag,
  IoSettings,
  IoSparkles,
  IoStorefront,
  IoSunny,
  IoSync,
  IoWallet,
} from "react-icons/io5";
import type { IconType } from "react-icons";
import { SidebarIcon } from "#/components/icons.tsx";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { useNewAccount } from "#/components/blocks/accounts-panel/index.ts";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
  Command,
} from "#/components/ui/command.tsx";
import { useNewTransaction } from "#/features/transaction-editor/index.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { useScreens, wrappedLink } from "#/hooks/use-screens.ts";
import { hiddenGroups, setGroupHidden } from "@aqmoney/core/lib/device-preferences.ts";
import { changeLocale } from "@aqmoney/core/lib/locale.ts";
import { hideGroupShortcut, shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import type { Shortcut } from "#/lib/shortcuts.ts";
import { changeTheme } from "@aqmoney/core/lib/theme.ts";
import { useSession, useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { useLockNow } from "@aqmoney/core/shared/lock/use-lock.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { locales } from "@aqmoney/core/shared/i18n/runtime.js";

// The palette's commands (DESIGN.md, Components): go to a screen, run an action, switch theme or
// language. Each action with a shortcut shows it; picking an item closes the palette. Loaded on
// its own, with cmdk, after the screen is up (`command-palette.tsx`).

interface PaletteItem {
  id: string;
  label: string;
  icon: IconType;
  shortcut?: Shortcut;
  keywords?: Array<string>;
  onSelect: () => void;
}

export function PaletteCommands({
  onOpenChange,
  panelLabel,
  onTogglePanel,
}: {
  onOpenChange: (open: boolean) => void;
  /** What the panel action does now: collapse or expand the panel, or show or hide the sheet. */
  panelLabel: string;
  onTogglePanel: () => void;
}) {
  const navigate = useNavigate();
  const { accounts } = useScreenSearch().accounts;
  const screens = useScreens();
  const session = useSession();
  const signOut = useSignOut();
  const lock = useLockNow();
  const syncNow = useSyncNow();
  const hiddenAll = useSelector(hiddenGroups.atom);
  const caps = useShortcutCaps();
  const newTransaction = useNewTransaction();
  const newAccount = useNewAccount();
  const wrapped = wrappedLink();

  const groups: Array<{ heading: string; items: Array<PaletteItem> }> = [
    {
      heading: m.palette_group_go(),
      items: [
        ...screens.map(({ id, label, icon, shortcut, link }) => ({
          id,
          label,
          icon,
          shortcut,
          onSelect: () => void navigate(link),
        })),
        ...(wrapped
          ? [
              {
                id: "wrapped",
                label: wrapped.label,
                icon: IoSparkles,
                onSelect: () => void navigate({ to: "/wrapped", search: wrapped.search }),
              },
            ]
          : []),
        {
          id: "settings",
          label: m.nav_settings(),
          icon: IoSettings,
          shortcut: shortcuts.settings,
          onSelect: () => void navigate({ to: "/settings", search: { accounts } }),
        },
        {
          id: "categories",
          label: m.categories_title(),
          icon: IoPricetag,
          shortcut: shortcuts.categories,
          onSelect: () => void navigate({ to: "/settings/categories", search: { accounts } }),
        },
        {
          id: "payees",
          label: m.payees_title(),
          icon: IoStorefront,
          shortcut: shortcuts.payees,
          onSelect: () => void navigate({ to: "/settings/payees", search: { accounts } }),
        },
        {
          id: "token",
          label: m.token_title(),
          icon: IoKey,
          onSelect: () =>
            void navigate({ to: "/settings", search: { accounts, section: "account" } }),
        },
      ],
    },
    {
      heading: m.palette_group_actions(),
      items: [
        {
          id: "new",
          label: m.transactions_new(),
          icon: IoAdd,
          shortcut: shortcuts.newTransaction,
          onSelect: newTransaction,
        },
        {
          id: "new-account",
          label: m.account_new(),
          icon: IoWallet,
          onSelect: newAccount,
        },
        {
          id: "sync",
          label: m.sync_now(),
          icon: IoSync,
          shortcut: shortcuts.syncNow,
          onSelect: () => syncNow.mutate(),
        },
        ...(
          [
            ["accounts", m.accounts_hide_accounts, m.accounts_show_accounts],
            ["savings", m.accounts_hide_savings, m.accounts_show_savings],
            ["debts", m.accounts_hide_debts, m.accounts_show_debts],
            ["loans", m.accounts_hide_loans, m.accounts_show_loans],
            ["reserves", m.accounts_hide_reserves, m.accounts_show_reserves],
          ] as const
        ).map(([group, hide, show]) => {
          const off = hiddenAll.includes(group);
          return {
            id: `hide-${group}`,
            label: off ? show() : hide(),
            icon: off ? IoEye : IoEyeOff,
            shortcut: hideGroupShortcut[group],
            onSelect: () => setGroupHidden(group, !off),
          };
        }),
        {
          id: "panel",
          label: panelLabel,
          icon: SidebarIcon,
          shortcut: shortcuts.togglePanel,
          onSelect: onTogglePanel,
        },
        // Signing out deletes this device's data, so it stays in Settings behind a confirmation;
        // leaving the demo loses nothing.
        ...(session === "demo"
          ? [
              {
                id: "leave-demo",
                label: m.demo_leave(),
                icon: IoLogOut,
                onSelect: () => signOut.mutate(),
              },
            ]
          : [
              {
                id: "lock",
                label: m.lock_now(),
                icon: IoLockClosed,
                onSelect: () => lock.mutate(),
              },
            ]),
      ],
    },
    {
      heading: m.palette_group_preferences(),
      items: [
        {
          id: "theme-system",
          label: m.palette_theme({ theme: m.theme_system() }),
          icon: IoDesktop,
          onSelect: () => changeTheme("system"),
        },
        {
          id: "theme-dark",
          label: m.palette_theme({ theme: m.theme_dark() }),
          icon: IoMoon,
          onSelect: () => changeTheme("dark"),
        },
        {
          id: "theme-light",
          label: m.palette_theme({ theme: m.theme_light() }),
          icon: IoSunny,
          onSelect: () => changeTheme("light"),
        },
        ...locales.map((locale): PaletteItem => ({
          id: `language-${locale}`,
          // named in itself, so a reader finds theirs in any language
          label: `${m.language_label()}: ${m.language_name({}, { locale })}`,
          // found by its English name ("Russian") and by the word for language in either
          keywords: [
            "language",
            "язык",
            "тіл",
            new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale,
          ],
          icon: IoLanguage,
          onSelect: () => changeLocale(locale),
        })),
      ],
    },
  ];

  return (
    <Command>
      {/* the dialog may have opened before this loaded, so the field takes focus itself */}
      <CommandInput placeholder={m.palette_placeholder()} autoFocus />
      <CommandList>
        <CommandEmpty>{m.palette_empty()}</CommandEmpty>
        {groups.map((group) => (
          <CommandGroup key={group.heading} heading={group.heading}>
            {group.items.map((item) => (
              <CommandItem
                key={item.id}
                // cmdk matches the query against the value; the label is what the reader types
                value={`${item.label} ${item.id}`}
                keywords={item.keywords}
                onSelect={() => {
                  onOpenChange(false);
                  item.onSelect();
                }}
              >
                <item.icon />
                {item.label}
                {item.shortcut && caps(item.shortcut) && (
                  <CommandShortcut>
                    <ShortcutKeys keys={caps(item.shortcut)} />
                  </CommandShortcut>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}
