import { Redirect } from "expo-router";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";

/** A link to nowhere opens the app, not Expo's own page. */
export default function NotFound() {
  return <Redirect href={useSession() === "empty" ? "/connect" : "/"} />;
}
