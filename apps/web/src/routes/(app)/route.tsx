import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod/mini";

import { AuthSkeleton, ShellSkeleton } from "#/components/boot-skeleton.tsx";
import { LockScreen, ProtectScreen } from "#/features/lock/index.ts";
import { rememberBootScreen } from "#/lib/boot.ts";
import { applyUpdate, canReload, holdReload, registerServiceWorker } from "#/lib/pwa.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { accountFilterSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { ensureSessionState, useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useAutoLock, useLockHere } from "@aqmoney/core/shared/lock/use-lock.ts";

import { AppShell } from "./-components/app-shell.tsx";

// The app behind the session gate: nothing stored sends the reader to connect, a locked app shows its lock screen in
// place of whatever page was asked for, so that page opens next, and an open session
// (a stored token, one ZenMoney stopped accepting, or the demo) gets the shell. Finance data renders in the browser
// only. The selected accounts live here, so the accounts panel and every screen below read the same
// ones. A link from when one account could be selected says `account`; it opens the same selection.
export const Route = createFileRoute("/(app)")({
  ssr: false,
  validateSearch: z.object({
    ...accountFilterSchema,
    account: optionalParam(z.string().check(z.minLength(1))),
  }),
  beforeLoad: async ({ context, location, search }) => {
    if (search.account !== undefined) {
      const { account, accounts = [] } = search;
      redirect({
        to: location.pathname,
        search: (prev: typeof search) => ({
          ...prev,
          account: undefined,
          accounts: [...new Set([...accounts, account])],
        }),
        replace: true,
        throw: true,
      });
    }
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state === "empty") {
      redirect({ to: "/connect", search: { redirect: location.href }, replace: true, throw: true });
    }
    // the demo is remembered by its own flag, in its tab only
    if (state !== "demo") {
      rememberBootScreen("app");
    }
  },
  // The skeleton is the frame the page booted with, so there is no flash to smooth over by
  // holding it (the router's default holds a pending component for 500 ms).
  pendingComponent: Booting,
  pendingMinMs: 0,
  component: AppRoute,
});

/** The mark alone for a reader who has to unlock first, the app's frame for the demo; as `bootScript` chose. */
function Booting() {
  return document.documentElement.dataset.boot === "app" ? <ShellSkeleton /> : <AuthSkeleton />;
}

function AppRoute() {
  const state = useSession();
  const navigate = useNavigate();
  const open = state === "ready" || state === "expired";
  // Whether this page has had the data open.
  const [opened, setOpened] = useState(open);
  if (open && !opened) {
    setOpened(true);
  }
  useAutoLock(useLockHere());
  useEffect(registerServiceWorker, []);
  // An update must not lock the app in the middle of something; it comes in at the next lock.
  useEffect(() => holdReload(open), [open]);
  // Locking closed the data. The page starts anew as well, so that nothing of it stays in the memory of this one.
  const leaving = opened && state === "locked" && canReload();
  useEffect(() => {
    if (leaving) {
      applyUpdate();
    }
  }, [leaving]);
  // Signing out, leaving the demo, or another tab signing out closes the session while a screen is
  // open: leave for the connect screen at once.
  useEffect(() => {
    if (state !== "empty") {
      return;
    }
    void navigate({ to: "/connect", search: { redirect: undefined }, replace: true });
  }, [state, navigate]);
  if (state === "loading" || state === "empty" || leaving) {
    return <Booting />;
  }
  if (state === "locked") {
    return <LockScreen />;
  }
  return state === "unprotected" ? <ProtectScreen /> : <AppShell />;
}
