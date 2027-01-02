import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod/mini";

import { AuthLayout } from "#/components/auth-layout.tsx";
import { AuthSkeleton } from "#/components/boot-skeleton.tsx";
import { rememberBootScreen } from "#/lib/boot.ts";
import { homePage } from "@aqmoney/core/lib/device-preferences.ts";
import { sessionKeys } from "@aqmoney/core/shared/api/zenmoney/keys.ts";
import { ensureSessionState, useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useAutoLock, useLockHere } from "@aqmoney/core/shared/lock/use-lock.ts";

import { returnToSchema } from "./-lib/return-to.ts";

// Connect: the screen for a reader without an open session, or with a token ZenMoney no longer
// accepts. The session lives in IndexedDB, so it renders in the browser only. A locked app, and a sign-in
// that waits for this device's password, are the app's own screens ((app)/route.tsx).
export const Route = createFileRoute("/(auth)")({
  ssr: false,
  validateSearch: z.object({ redirect: returnToSchema }),
  beforeLoad: async ({ context, search, location }) => {
    // Back from the server's login page the reader is replacing whatever is stored. Reopening it first would
    // redirect into the app before the code is traded, and its old, refused tokens would show as expired.
    if (location.pathname === "/connect/callback") {
      context.queryClient.setQueryData(sessionKeys.state(), "empty");
      rememberBootScreen("connect");
      return;
    }
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state !== "empty" && state !== "expired") {
      redirect({ href: search.redirect ?? homePage.atom.get(), replace: true, throw: true });
    }
    rememberBootScreen("connect");
  },
  // As for the app's skeleton: the page booted with it, so it is not held once the screen is ready.
  pendingComponent: AuthSkeleton,
  pendingMinMs: 0,
  component: AuthRoute,
});

function AuthRoute() {
  const state = useSession();
  const { redirect: returnTo } = Route.useSearch();
  const navigate = useNavigate();
  useAutoLock(useLockHere());

  // Connecting or starting the demo opens the session: go where the reader was headed.
  useEffect(() => {
    if (state !== "loading" && state !== "empty" && state !== "expired") {
      void navigate({ href: returnTo ?? homePage.atom.get(), replace: true });
    }
  }, [state, returnTo, navigate]);

  return (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  );
}
