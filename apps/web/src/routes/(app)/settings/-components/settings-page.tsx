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

import { IconChip } from "#/components/icon-chip.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { ScrollRow } from "#/components/scroll-row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { DeviceSyncCard } from "#/features/device-sync/index.ts";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { MembersCard, ZenMoneyMembersCard } from "#/features/members/index.ts";
import { SignOutDialog } from "#/features/sign-out/index.ts";
import { SyncSummary } from "#/features/sync-status/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { RestoreBackupCard } from "#/features/restore-backup/index.ts";
import { ZenMoneyLink } from "#/features/zenmoney-link/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { install, useInstallPrompt } from "#/lib/pwa.ts";
import {
  useBackend,
  useIsMainUser,
  useSession,
  useSignOut,
} from "#/shared/api/zenmoney/session.ts";
import { useUser } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { SETTINGS_SECTIONS } from "../-lib/sections.ts";
import { TransactionAccountField } from "./transaction-account-field.tsx";
import { CurrencyFormatField } from "./currency-format-field.tsx";
import { ExchangeRates } from "./exchange-rates.tsx";
import { Experiments } from "./experiments.tsx";
import { ExportData } from "./export-data.tsx";
import { HomePageField } from "./home-page-field.tsx";
import { MenuOrderField } from "./menu-order-field.tsx";
import { ShortcutsCard } from "./shortcuts-card.tsx";
import { ZenMoneySettings } from "./zenmoney-settings.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

export function SettingsPage() {
  const session = useSession();
  const { accounts, section = "general" } = useSearch({ from: "/(app)/settings/" });
  const navigate = useNavigate();
  const signOut = useSignOut();
  const installPrompt = useInstallPrompt();
  const demo = session === "demo";
  // an AqMoney sign-in keeps no ZenMoney token to show
  const aqmoney = useBackend() === "aqmoney";
  const main = useIsMainUser();
  const user = useUser().data;
  const titles = {
    general: m.settings_section_general(),
    data: m.settings_section_data(),
    sync: m.settings_sync(),
    keyboard: m.settings_keyboard(),
    account: m.settings_account(),
  };

  // One column of sections at a width a row reads at; every row puts its label on the card's
  // content edge and its control on the right.
  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_settings()}</PageHeaderTitle>
      </PageHeader>
      <div className="flex w-full max-w-2xl flex-col gap-3 max-sm:gap-2">
        <ScrollRow>
          <SegmentedControl
            aria-label={m.settings_sections()}
            value={section}
            values={SETTINGS_SECTIONS}
            onValueChange={(next) =>
              void navigate({
                to: "/settings",
                search: (prev) => ({ ...prev, section: next }),
                replace: true,
              })
            }
          >
            {SETTINGS_SECTIONS.map((value) => (
              <ToggleGroupItem key={value} value={value}>
                {titles[value]}
              </ToggleGroupItem>
            ))}
          </SegmentedControl>
        </ScrollRow>

        {section === "general" && (
          <>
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

            <Experiments />
          </>
        )}

        {section === "data" && (
          <>
            <Lists />

            {!demo && <BanksLink />}

            <ExchangeRates />

            <ExportData />
          </>
        )}

        {section === "sync" && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>{m.settings_sync()}</CardTitle>
              </CardHeader>
              <CardContent>
                <SyncSummary />
              </CardContent>
            </Card>

            {!demo && <DeviceSyncCard />}

            {/* a copy of a whole ZenMoney account and a backup are the main user's to bring in */}
            {aqmoney && main && <ZenMoneyLink />}

            {!demo && (aqmoney ? main : user?.parent === null) && <RestoreBackupCard />}
          </>
        )}

        {section === "keyboard" && <ShortcutsCard />}

        {section === "account" && (
          <>
            {!demo && (aqmoney ? <MembersCard /> : <ZenMoneyMembersCard />)}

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
          </>
        )}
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
