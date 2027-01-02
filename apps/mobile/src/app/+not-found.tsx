import { Redirect } from "expo-router";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";

/** A link to nowhere opens the app, not Expo's own page. */
export default function NotFound() {
  const session = useSession();
  if (session === "empty") {
    return <Redirect href="/connect" />;
  }
  if (session === "locked") {
    return <Redirect href="/lock" />;
  }
  if (session === "unprotected") {
    return <Redirect href="/protect" />;
  }
  return <Redirect href="/" />;
}
