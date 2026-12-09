import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod/mini";

import { ShellSkeleton } from "#/components/boot-skeleton.tsx";
import { rememberBootScreen } from "#/lib/boot.ts";
import { registerServiceWorker } from "#/lib/pwa.ts";
import { ensureSessionState, useSession } from "#/shared/api/zenmoney/session.ts";

import { AppShell } from "./-components/app-shell.tsx";

// The app behind the session gate: nothing stored sends the reader to connect, and an open session
// (a stored token, one ZenMoney stopped accepting, or the demo) gets the shell. Finance data renders in the browser
// only. The selected account lives here, so every screen below filters by it.
export const Route = createFileRoute("/(app)")({
  ssr: false,
  validateSearch: z.object({
    account: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  beforeLoad: async ({ context, location }) => {
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state === "empty") {
      throw redirect({ to: "/connect", search: { redirect: location.href }, replace: true });
    }
    // the demo is remembered by its own flag, in its tab only
    if (state === "ready") rememberBootScreen("app");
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
    if (state !== "empty") return;
    void navigate({ to: "/connect", search: { redirect: undefined }, replace: true });
  }, [state, navigate]);
  if (state === "loading" || state === "empty") return <ShellSkeleton />;
  return <AppShell />;
}
