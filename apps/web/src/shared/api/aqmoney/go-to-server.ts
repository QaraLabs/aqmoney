import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import {
  AQMONEY_SERVER,
  oauthClient,
  startSignIn,
} from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import type { SignInPurpose } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";

/**
 * Leaves for an AqMoney server's own page (ours unless another is named), to sign in or to create an account. It
 * sends the reader back to /connect/callback.
 */
export async function goToServer({
  page,
  server = AQMONEY_SERVER,
  purpose,
}: {
  page: "login" | "create";
  server?: string;
  purpose?: SignInPurpose;
}): Promise<void> {
  const url = await startSignIn(
    { server, page, locale: getLocale(), purpose },
    oauthClient(location.origin),
    sessionStorage,
  );
  location.assign(url);
}
