import {
  ArrowsClockwiseIcon,
  ArrowsLeftRightIcon,
  CalendarCheckIcon,
  ChartLineUpIcon,
  ChartPieSliceIcon,
  EyeIcon,
  EyeSlashIcon,
  GearSixIcon,
  KeyIcon,
  MonitorIcon,
  MoonIcon,
  PiggyBankIcon,
  PlusIcon,
  SidebarSimpleIcon,
  SignOutIcon,
  SquaresFourIcon,
  StorefrontIcon,
  SunIcon,
  TagIcon,
  TranslateIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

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
import { hiddenGroups, setGroupHidden } from "#/lib/device-preferences.ts";
import { changeLocale } from "#/lib/locale.ts";
import { hideGroupShortcut, shortcuts, useShortcutCaps, type Shortcut } from "#/lib/shortcuts.ts";
import { changeTheme } from "#/lib/theme.ts";
import { useSession, useSignOut } from "#/shared/api/zenmoney/session.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";
import { locales } from "#/shared/i18n/runtime.js";

// The palette's commands (DESIGN.md, Components): go to a screen, run an action, switch theme or
// language. Each action with a shortcut shows it; picking an item closes the palette. Loaded on
// its own, with cmdk, after the screen is up (`command-palette.tsx`).

interface PaletteItem {
  id: string;
  label: string;
  icon: Icon;
  shortcut?: Shortcut;
  keywords?: string[];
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
  const keep = useScreenSearch();
  const { accounts } = keep.accounts;
  const session = useSession();
  const signOut = useSignOut();
  const syncNow = useSyncNow();
  const hiddenAll = useSelector(hiddenGroups.atom);
  const caps = useShortcutCaps();
  const newTransaction = useNewTransaction();

  const groups: { heading: string; items: PaletteItem[] }[] = [
    {
      heading: m.palette_group_go(),
      items: [
        {
          id: "overview",
          label: m.nav_overview(),
          icon: SquaresFourIcon,
          shortcut: shortcuts.overview,
          onSelect: () => void navigate({ to: "/overview", search: keep.month }),
        },
        {
          id: "transactions",
          label: m.nav_transactions(),
          icon: ArrowsLeftRightIcon,
          shortcut: shortcuts.transactions,
          onSelect: () => void navigate({ to: "/transactions", search: { accounts } }),
        },
        {
          id: "plan",
          label: m.nav_plan(),
          icon: CalendarCheckIcon,
          shortcut: shortcuts.plan,
          onSelect: () => void navigate({ to: "/plan", search: keep.plan }),
        },
        {
          id: "breakdown",
          label: m.nav_breakdown(),
          icon: ChartPieSliceIcon,
          shortcut: shortcuts.breakdown,
          onSelect: () => void navigate({ to: "/analytics", search: keep.month }),
        },
        {
          id: "savings",
          label: m.nav_savings(),
          icon: PiggyBankIcon,
          shortcut: shortcuts.savings,
          onSelect: () => void navigate({ to: "/savings", search: keep.savings }),
        },
        {
          id: "trends",
          label: m.nav_trends(),
          icon: ChartLineUpIcon,
          shortcut: shortcuts.trends,
          onSelect: () => void navigate({ to: "/trends", search: keep.trends }),
        },
        {
          id: "settings",
          label: m.nav_settings(),
          icon: GearSixIcon,
          onSelect: () => void navigate({ to: "/settings", search: { accounts } }),
        },
        {
          id: "categories",
          label: m.categories_title(),
          icon: TagIcon,
          onSelect: () => void navigate({ to: "/settings/categories", search: { accounts } }),
        },
        {
          id: "payees",
          label: m.payees_title(),
          icon: StorefrontIcon,
          onSelect: () => void navigate({ to: "/settings/payees", search: { accounts } }),
        },
        {
          id: "token",
          label: m.token_title(),
          icon: KeyIcon,
          onSelect: () => void navigate({ to: "/token", search: { accounts } }),
        },
      ],
    },
    {
      heading: m.palette_group_actions(),
      items: [
        {
          id: "new",
          label: m.transactions_new(),
          icon: PlusIcon,
          shortcut: shortcuts.newTransaction,
          onSelect: newTransaction,
        },
        {
          id: "sync",
          label: m.sync_now(),
          icon: ArrowsClockwiseIcon,
          onSelect: () => syncNow.mutate(),
        },
        ...(
          [
            ["accounts", m.accounts_hide_accounts, m.accounts_show_accounts],
            ["savings", m.accounts_hide_savings, m.accounts_show_savings],
            ["debts", m.accounts_hide_debts, m.accounts_show_debts],
            ["loans", m.accounts_hide_loans, m.accounts_show_loans],
          ] as const
        ).map(([group, hide, show]) => {
          const off = hiddenAll.includes(group);
          return {
            id: `hide-${group}`,
            label: off ? show() : hide(),
            icon: off ? EyeIcon : EyeSlashIcon,
            shortcut: hideGroupShortcut[group],
            onSelect: () => setGroupHidden(group, !off),
          };
        }),
        {
          id: "panel",
          label: panelLabel,
          icon: SidebarSimpleIcon,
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
                icon: SignOutIcon,
                onSelect: () => signOut.mutate(),
              },
            ]
          : []),
      ],
    },
    {
      heading: m.palette_group_preferences(),
      items: [
        {
          id: "theme-system",
          label: m.palette_theme({ theme: m.theme_system() }),
          icon: MonitorIcon,
          onSelect: () => changeTheme("system"),
        },
        {
          id: "theme-dark",
          label: m.palette_theme({ theme: m.theme_dark() }),
          icon: MoonIcon,
          onSelect: () => changeTheme("dark"),
        },
        {
          id: "theme-light",
          label: m.palette_theme({ theme: m.theme_light() }),
          icon: SunIcon,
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
          icon: TranslateIcon,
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
