// Moves an account made with an email and a password, which its server could read, into one that only its devices can.
import { ApiError, isBehind, readOldAccount, removeOldAccount } from "../vault/api.ts";
import type { Api, OldCredentials } from "../vault/api.ts";
import { OpenAccount, Refused } from "./OpenAccount.ts";

/** How often the old account may change under the move. */
const MAX_TRIES = 3;

/** Whether the old account is still there; one that cannot be asked counts as there. */
const remains = (server: string, credentials: OldCredentials): Promise<boolean> =>
  readOldAccount(server, credentials).then(
    () => true,
    (error: unknown) => !(error instanceof ApiError && error.code === "wrong_credentials"),
  );

/**
 * The account of `credentials` in an account of `api`'s key, and whether the old one could not be deleted. It is deleted
 * only once the new one reads the same on a second opening, and only as it was read. Where it is shared, the others'
 * logins and what the server keeps for them end with it, so that needs `withMembers`; else `has_members` is thrown.
 */
export async function move(
  api: Api,
  credentials: OldCredentials,
  withMembers = false,
): Promise<{ readonly account: OpenAccount; readonly oldRemains: boolean }> {
  for (let tries = 1; ; tries++) {
    const old = await readOldAccount(api.server, credentials);
    if (old.members > 0 && !withMembers) {
      throw new Refused("has_members");
    }
    const account = await OpenAccount.moveIn(api, old);
    try {
      await removeOldAccount(api.server, credentials, old.state);
      return { account, oldRemains: false };
    } catch (error) {
      if (!isBehind(error)) {
        // The answer may be all that was lost, and the new account the only one left: it stays in any case.
        return { account, oldRemains: await remains(api.server, credentials) };
      }
      // Another device wrote to the old one meanwhile, so this is not all of it, and is made anew.
      try {
        await account.discard();
      } catch (error_) {
        if (!isBehind(error_)) {
          await account.close();
          throw error_;
        }
        // Someone has written to this one as well: both stay.
        return { account, oldRemains: true };
      }
      if (tries === MAX_TRIES) {
        throw error;
      }
    }
  }
}
