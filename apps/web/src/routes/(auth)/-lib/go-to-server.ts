import { AQMONEY_SERVER, oauthClient, startSignIn } from "#/shared/api/aqmoney/oauth.ts";
import { getLocale } from "#/shared/i18n/runtime.js";

/**
 * Leaves for the AqMoney server's own page, to sign in or to create an account. It sends the reader
 * back to /connect/callback.
 */
export async function goToServer(page: "login" | "create"): Promise<void> {
  const url = await startSignIn(
    { server: AQMONEY_SERVER, page, locale: getLocale() },
    oauthClient(location.origin),
    sessionStorage,
  );
  location.assign(url);
}
