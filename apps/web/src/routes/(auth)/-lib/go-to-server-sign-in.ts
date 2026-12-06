import { oauthClient, startSignIn } from "#/shared/api/aqmoney/oauth.ts";

/**
 * Leaves for the AqMoney server's own login page, which sends the reader back to /connect/callback.
 * `created`: the account was made just now, so the callback offers the import before opening it.
 */
export async function goToServerSignIn(server: string, created: boolean): Promise<void> {
  const url = await startSignIn({ server, created }, oauthClient(location.origin), sessionStorage);
  location.assign(url);
}
