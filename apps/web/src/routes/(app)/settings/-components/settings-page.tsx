import {
  ArrowSquareOutIcon,
  CaretRightIcon,
  DownloadSimpleIcon,
  KeyIcon,
  SignOutIcon,
} from "@phosphor-icons/react";
import { cn } from "cn";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";

import { IconChip } from "#/components/icon-chip.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { DeviceSyncCard } from "#/features/device-sync/index.ts";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { MembersCard, ZenMoneyMembersCard } from "#/features/members/index.ts";
import { SignOutDialog } from "#/features/sign-out/index.ts";
import { SyncSummary } from "#/features/sync-status/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { RestoreBackupCard } from "#/features/restore-backup/index.ts";
import { ZenMoneyLink } from "#/features/zenmoney-link/index.ts";
import { install, useInstallPrompt } from "#/lib/pwa.ts";
import {
  useBackend,
  useIsMainUser,
  useSession,
  useSignOut,
} from "#/shared/api/zenmoney/session.ts";
import { useUser } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { LayoutSettings } from "./layout-settings.tsx";
import { HomePageField } from "./home-page-field.tsx";
import { SettingsNav, sectionTitle } from "./settings-nav.tsx";
import { SubpageTitle } from "./subpage-title.tsx";
import { TransactionAccountField } from "./transaction-account-field.tsx";
import { CurrencyFormatField } from "./currency-format-field.tsx";
import { ExchangeRates } from "./exchange-rates.tsx";
import { ExportData } from "./export-data.tsx";
import { ShortcutsCard } from "./shortcuts-card.tsx";
import { ZenMoneySettings } from "./zenmoney-settings.tsx";

const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

export function SettingsPage() {
  const session = useSession();
  const { accounts, section: chosen } = useSearch({ from: "/(app)/settings/" });
  const section = chosen ?? "appearance";
  const navigate = useNavigate();
  const signOut = useSignOut();
  const installPrompt = useInstallPrompt();
  const demo = session === "demo";
  // an AqMoney sign-in keeps no ZenMoney token to show
  const aqmoney = useBackend() === "aqmoney";
  const main = useIsMainUser();
  const user = useUser().data;

  // The list of sections beside the open one, at a width a row reads at. Where both do not fit (a
  // phone, or the accounts kept beside a small window) the list comes first and a section opens
  // over it, with Back in the title: the container decides, not the screen.
  return (
    <Page className="@container">
      <PageHeader>
        <PageHeaderTitle className={cn(chosen && "@max-2xl:hidden")}>
          {m.nav_settings()}
        </PageHeaderTitle>
        {chosen && (
          <div className="contents @2xl:hidden">
            <SubpageTitle>{sectionTitle[chosen]()}</SubpageTitle>
          </div>
        )}
      </PageHeader>
      <div className="flex items-start gap-6">
        <SettingsNav open={section} chosen={chosen !== undefined} />
        <div
          className={cn(
            "flex max-w-2xl min-w-0 flex-1 flex-col gap-3 max-sm:gap-2",
            !chosen && "@max-2xl:hidden",
          )}
        >
          {section === "appearance" && (
            <Card>
              <CardHeader>
                <CardTitle>{m.settings_appearance()}</CardTitle>
              </CardHeader>
              <CardContent>
                <FieldGroup className="gap-5">
                  <ThemeSwitcher className="flex-wrap justify-between" />
                  <LanguageSwitcher className="flex-wrap justify-between" />
                  <CurrencyFormatField />
                  <HomePageField />
                </FieldGroup>
              </CardContent>
            </Card>
          )}

          {section === "layout" && <LayoutSettings />}

          {section === "money" && (
            <>
              <ZenMoneySettings />
              <TransactionAccountField />
              <ExchangeRates />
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

              {/* a copy of a whole ZenMoney account is the main user's to bring in */}
              {aqmoney && main && <ZenMoneyLink />}
            </>
          )}

          {section === "files" && (
            <>
              <ExportData />
              {/* and so is a backup */}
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
      </div>
    </Page>
  );
}
