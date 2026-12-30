import { openAuthSessionAsync } from "expo-web-browser";

import { platform } from "@aqmoney/core/platform.ts";
import type { AqMoneySignIn } from "@aqmoney/core/connect/server-link.ts";
import {
  AQMONEY_SERVER,
  finishSignIn,
  NATIVE_REDIRECT_URI,
  startSignIn,
} from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

export type ServerPage = "login" | "create";

/**
 * Opens an AqMoney server's own page (ours unless another is named) in a browser sheet, where the password is typed,
 * and trades what it sends back for tokens. Null when the reader closed the sheet.
 */
export async function signInOnServer({
  page,
  server = AQMONEY_SERVER,
}: {
  page: ServerPage;
  server?: string | undefined;
}): Promise<{ signIn: AqMoneySignIn; created: boolean } | null> {
  const client = platform.oauthClient();
  const url = await startSignIn({ server, page, locale: getLocale() }, client, sessionStorage);
  // nothing of the sheet's session stays, so the next sign-in here starts from the password
  const result = await openAuthSessionAsync(url, NATIVE_REDIRECT_URI, {
    preferEphemeralSession: true,
  });
  if (result.type !== "success") {
    return null;
  }
  const query = result.url.slice(result.url.indexOf("?") + 1).replace(/#.*$/, "");
  const answer = await finishSignIn(new URLSearchParams(query), client, sessionStorage);
  return {
    created: answer.created,
    signIn: {
      token: answer.tokens.accessToken,
      aqmoney: {
        server: answer.server,
        refreshToken: answer.tokens.refreshToken,
        expiresAt: answer.tokens.expiresAt,
      },
    },
  };
}
