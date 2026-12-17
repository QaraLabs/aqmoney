import {
  ArrowSquareOutIcon,
  BankIcon,
  CaretRightIcon,
  DownloadSimpleIcon,
  KeyIcon,
  SignOutIcon,
  StorefrontIcon,
  TagIcon,
} from "@phosphor-icons/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { IconChip } from "#/components/icon-chip.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { DeviceSyncCard } from "#/features/device-sync/index.ts";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { MembersCard } from "#/features/members/index.ts";
import { SignOutDialog } from "#/features/sign-out/index.ts";
import { SyncSummary } from "#/features/sync-status/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { RestoreBackupCard } from "#/features/restore-backup/index.ts";
import { ZenMoneyLink } from "#/features/zenmoney-link/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import { characterKeyShortcuts } from "#/lib/device-preferences.ts";
import { install, useInstallPrompt } from "#/lib/pwa.ts";
import { hideGroupShortcut, useShortcutCaps } from "#/lib/shortcuts.ts";
import {
  useBackend,
  useIsMainUser,
  useSession,
  useSignOut,
} from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { TransactionAccountField } from "./transaction-account-field.tsx";
import { CurrencyFormatField } from "./currency-format-field.tsx";
import { ExchangeRates } from "./exchange-rates.tsx";
import { Experiments } from "./experiments.tsx";
import { ExportData } from "./export-data.tsx";
import { HomePageField } from "./home-page-field.tsx";
import { MenuOrderField } from "./menu-order-field.tsx";
import { ZenMoneySettings } from "./zenmoney-settings.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

export function SettingsPage() {
  const session = useSession();
  const { accounts } = useSearch({ strict: false });
  const signOut = useSignOut();
  const navigate = useNavigate();
  const characterKeys = useSelector(characterKeyShortcuts.atom);
  const caps = useShortcutCaps();
  const installPrompt = useInstallPrompt();
  const demo = session === "demo";
  // an AqMoney sign-in keeps no ZenMoney token to show
  const aqmoney = useBackend() === "aqmoney";
  const main = useIsMainUser();
  // the screens' shortcuts, in the rail's order; none on a touch-first device, like every cap
  const screens = useScreens().map(({ label, shortcut }) => [label, caps(shortcut)] as const);
  // each account group's hide shortcut, in the panel's order
  const groups = [
    [m.accounts_group_accounts(), caps(hideGroupShortcut.accounts)],
    [m.accounts_group_savings(), caps(hideGroupShortcut.savings)],
    [m.accounts_group_debts(), caps(hideGroupShortcut.debts)],
    [m.accounts_group_loans(), caps(hideGroupShortcut.loans)],
  ] as const;

  // One column of sections at a width a row reads at; every row puts its label on the card's
  // content edge and its control on the right.
  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_settings()}</PageHeaderTitle>
      </PageHeader>
      <div className="flex w-full max-w-2xl flex-col gap-3 max-sm:gap-2">
        <Card>
          <CardHeader>
            <CardTitle>{m.settings_appearance()}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup className="gap-5">
              <LanguageSwitcher className="justify-between" />
              <ThemeSwitcher className="flex-wrap justify-between" />
              <CurrencyFormatField />
              <HomePageField />
              <MenuOrderField />
            </FieldGroup>
          </CardContent>
        </Card>

        <TransactionAccountField />

        <ZenMoneySettings />

        <Lists />

        {!demo && <BanksLink />}

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_keyboard()}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup className="gap-5">
              {screens[0]?.[1] && (
                <ShortcutList
                  title={m.settings_screen_keys()}
                  description={m.settings_screen_keys_description()}
                  items={screens}
                />
              )}
              <Field orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor="character-keys">{m.settings_character_keys()}</FieldLabel>
                <Switch
                  id="character-keys"
                  checked={characterKeys}
                  onCheckedChange={(checked) => characterKeyShortcuts.set(checked)}
                />
              </Field>
              {groups[0][1] && (
                <ShortcutList
                  title={m.settings_hide_keys()}
                  description={m.settings_hide_keys_description()}
                  items={groups}
                />
              )}
            </FieldGroup>
          </CardContent>
        </Card>

        <Experiments />

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_sync()}</CardTitle>
          </CardHeader>
          <CardContent>
            <SyncSummary />
          </CardContent>
        </Card>

        {!demo && <DeviceSyncCard />}

        {aqmoney && <MembersCard />}

        {/* a copy of a whole ZenMoney account and a backup are the main user's to bring in */}
        {aqmoney && main && <ZenMoneyLink />}

        {aqmoney && main && <RestoreBackupCard />}

        <ExchangeRates />

        <ExportData />

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_account()}</CardTitle>
          </CardHeader>
          {demo ? (
            <CardContent>
              <Button
                variant="secondary"
                className="max-sm:w-full"
                disabled={signOut.isPending}
                onClick={() => signOut.mutate()}
              >
                {signOut.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SignOutIcon data-icon="inline-start" />
                )}
                {m.demo_leave()}
              </Button>
            </CardContent>
          ) : (
            <>
              {/* the row runs the card's width less 12px, its content on the card's edge */}
              {!aqmoney && (
                <div className="flex flex-col px-3 max-sm:px-1">
                  <Row render={<Link to="/token" search={{ accounts }} />}>
                    <IconChip>
                      <KeyIcon />
                    </IconChip>
                    <RowContent>
                      <RowTitle>{m.token_title()}</RowTitle>
                      <RowDescription>{m.token_settings_description()}</RowDescription>
                    </RowContent>
                    <RowTrailing>
                      <CaretRightIcon className="size-[18px] text-muted-foreground" />
                    </RowTrailing>
                  </Row>
                </div>
              )}
              <CardContent>
                <SignOutDialog
                  className="max-sm:w-full"
                  onSignedOut={() => void navigate({ to: "/connect", replace: true })}
                />
              </CardContent>
            </>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_about()}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-muted-foreground">
              {m.settings_version({ version: import.meta.env.APP_VERSION })}
            </span>
            {installPrompt && (
              <Button variant="ghost" onClick={() => void install(installPrompt)}>
                <DownloadSimpleIcon data-icon="inline-start" />
                {m.settings_install()}
              </Button>
            )}
            <Button
              variant="ghost"
              render={<a href={REPOSITORY} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              {m.settings_source()}
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}

/** The ZenMoney lists this app edits: categories and payees, each a screen of its own. */
function Lists() {
  const { accounts } = useSearch({ strict: false });
  const state = useLedger();
  const ledger = state.ledger;
  const lists = [
    {
      to: "/settings/categories",
      icon: TagIcon,
      title: m.categories_title(),
      count: ledger && m.categories_count({ count: ledger.tags.length }),
    },
    {
      to: "/settings/payees",
      icon: StorefrontIcon,
      title: m.payees_title(),
      count: ledger && m.payees_count({ count: ledger.merchants.length }),
    },
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_lists()}</CardTitle>
      </CardHeader>
      {/* rows run the card's width less 12px, their content on the card's edge */}
      <div className="flex flex-col px-3 max-sm:px-1">
        {lists.map(({ to, icon: Icon, title, count }) => (
          <Row key={to} render={<Link to={to} search={{ accounts }} />}>
            <IconChip>
              <Icon />
            </IconChip>
            <RowContent>
              <RowTitle>{title}</RowTitle>
              {count && <RowDescription>{count}</RowDescription>}
            </RowContent>
            <RowTrailing>
              <CaretRightIcon className="size-[18px] text-muted-foreground" />
            </RowTrailing>
          </Row>
        ))}
      </div>
    </Card>
  );
}

/** Bank sync, a screen of its own. */
function BanksLink() {
  const { accounts } = useSearch({ strict: false });
  return (
    <Card>
      <div className="flex flex-col px-3 max-sm:px-1">
        <Row render={<Link to="/settings/banks" search={{ accounts }} />}>
          <IconChip>
            <BankIcon />
          </IconChip>
          <RowContent>
            <RowTitle>{m.banks_title()}</RowTitle>
          </RowContent>
          <RowTrailing>
            <CaretRightIcon className="size-[18px] text-muted-foreground" />
          </RowTrailing>
        </Row>
      </div>
    </Card>
  );
}

/** A titled list of actions and their key caps. */
function ShortcutList({
  title,
  description,
  items,
}: {
  title: string;
  description: string;
  items: readonly (readonly [string, string[] | undefined])[];
}) {
  return (
    <Field>
      <FieldContent>
        <FieldTitle>{title}</FieldTitle>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
      <dl className="flex flex-col gap-2">
        {items.map(([name, keys]) => (
          <div key={name} className="flex items-center justify-between gap-4">
            <dt>{name}</dt>
            <dd>
              <ShortcutKeys keys={keys} />
            </dd>
          </div>
        ))}
      </dl>
    </Field>
  );
}
