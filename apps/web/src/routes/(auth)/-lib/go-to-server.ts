import { AQMONEY_SERVER, oauthClient, startSignIn } from "#/shared/api/aqmoney/oauth.ts";
import { getLocale } from "#/shared/i18n/runtime.js";

/**
 * Leaves for an AqMoney server's own page (ours unless another is named), to sign in or to create an account. It sends the reader
 * back to /connect/callback.
 */
export async function goToServer({
  page,
  server = AQMONEY_SERVER,
}: {
  page: "login" | "create";
  server?: string;
}): Promise<void> {
  const url = await startSignIn(
    { server, page, locale: getLocale() },
    oauthClient(location.origin),
    sessionStorage,
  );
  location.assign(url);
}
