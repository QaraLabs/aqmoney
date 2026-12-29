import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod/mini";

import { ShellSkeleton } from "#/components/boot-skeleton.tsx";
import { rememberBootScreen } from "#/lib/boot.ts";
import { registerServiceWorker } from "#/lib/pwa.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { accountFilterSchema } from "@aqmoney/core/lib/transaction-filters.ts";
import { ensureSessionState, useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";

import { AppShell } from "./-components/app-shell.tsx";

// The app behind the session gate: nothing stored sends the reader to connect, and an open session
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
    if (state === "ready") {
      rememberBootScreen("app");
    }
  },
  // The skeleton is the frame the page booted with, so there is no flash to smooth over by
  // holding it (the router's default holds a pending component for 500 ms).
  pendingComponent: ShellSkeleton,
  pendingMinMs: 0,
  component: AppRoute,
});

function AppRoute() {
  const state = useSession();
  const navigate = useNavigate();
  useEffect(registerServiceWorker, []);
  // Signing out, leaving the demo, or another tab signing out closes the session while a screen is
  // open: leave for the connect screen at once.
  useEffect(() => {
    if (state !== "empty") {
      return;
    }
    void navigate({ to: "/connect", search: { redirect: undefined }, replace: true });
  }, [state, navigate]);
  if (state === "loading" || state === "empty") {
    return <ShellSkeleton />;
  }
  return <AppShell />;
}
