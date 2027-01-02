import { IoDownload, IoLogOut, IoOpen } from "react-icons/io5";
import { useNavigate, useSearch } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { DeviceSyncCard } from "#/features/device-sync/index.ts";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { LockSettings } from "#/features/lock/index.ts";
import { MembersCard, ZenMoneyMembersCard } from "#/features/members/index.ts";
import { SignOutDialog } from "#/features/sign-out/index.ts";
import { SyncSummary } from "#/features/sync-status/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { RestoreBackupCard } from "#/features/restore-backup/index.ts";
import { ZenMoneyLink } from "#/features/zenmoney-link/index.ts";
import { install, useInstallPrompt } from "#/lib/pwa.ts";
import { privacyPage, REPOSITORY } from "@aqmoney/core/lib/repository.ts";
import {
  useBackend,
  useIsMainUser,
  useSession,
  useSignOut,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useUser } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { LabsSettings } from "./labs-settings.tsx";
import { LayoutSettings } from "./layout-settings.tsx";
import { HomePageField } from "./home-page-field.tsx";
import { SettingsSection } from "./settings-section.tsx";
import { TokenField } from "./token-field.tsx";
import { TransactionAccountField } from "./transaction-account-field.tsx";
import { ExchangeRates } from "./exchange-rates.tsx";
import { ExportData } from "./export-data.tsx";
import { ShortcutSettings } from "./shortcut-settings.tsx";
import { ZenMoneySettings } from "./zenmoney-settings.tsx";
import { AppVersion } from "./app-version.tsx";

export function SettingsPage() {
  const session = useSession();
  const { section = "appearance" } = useSearch({ from: "/(app)/settings/" });
  const navigate = useNavigate();
  const signOut = useSignOut();
  const installPrompt = useInstallPrompt();
  const demo = session === "demo";
  // an AqMoney sign-in keeps no ZenMoney token to show
  const aqmoney = useBackend() === "aqmoney";
  const main = useIsMainUser();
  const user = useUser().data;

  return (
    <SettingsSection id={section}>
      {section === "appearance" && (
        <Card>
          <CardContent>
            <FieldGroup className="gap-5">
              <ThemeSwitcher className="flex-wrap justify-between" />
              <LanguageSwitcher className="flex-wrap justify-between" />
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

      {section === "keyboard" && <ShortcutSettings />}

      {section === "labs" && <LabsSettings />}

      {section === "security" && !demo && <LockSettings />}

      {section === "account" && (
        <>
          <Card>
            <CardContent className="flex flex-col items-start gap-6">
              {demo ? (
                <Button
                  variant="secondary"
                  className="max-sm:w-full"
                  disabled={signOut.isPending}
                  onClick={() => signOut.mutate()}
                >
                  {signOut.isPending ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <IoLogOut data-icon="inline-start" />
                  )}
                  {m.demo_leave()}
                </Button>
              ) : (
                <>
                  {!aqmoney && <TokenField />}
                  <SignOutDialog
                    className="max-sm:w-full"
                    onSignedOut={() => void navigate({ to: "/connect", replace: true })}
                  />
                </>
              )}
            </CardContent>
          </Card>

          {!demo && (aqmoney ? <MembersCard /> : <ZenMoneyMembersCard />)}

          {installPrompt && (
            <Card>
              <CardHeader>
                <CardTitle>{m.settings_install()}</CardTitle>
                <CardAction>
                  <Button variant="secondary" onClick={() => void install(installPrompt)}>
                    <IoDownload data-icon="inline-start" />
                    {m.settings_install_action()}
                  </Button>
                </CardAction>
              </CardHeader>
            </Card>
          )}
        </>
      )}

      {section === "about" && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2">
            <AppVersion />
            <div className="-mx-3.5 flex flex-wrap">
              {[
                { label: m.settings_source(), href: REPOSITORY },
                { label: m.settings_privacy(), href: privacyPage() },
              ].map(({ label, href }) => (
                <Button
                  key={href}
                  variant="ghost"
                  render={<a href={href} target="_blank" rel="noreferrer" />}
                  nativeButton={false}
                >
                  {label}
                  <IoOpen data-icon="inline-end" />
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </SettingsSection>
  );
}
