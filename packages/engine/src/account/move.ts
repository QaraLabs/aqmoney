// Moves an account made with an email and a password, which its server could read, into one that only its devices can.
import { ApiError, readOldAccount, removeOldAccount } from "../vault/api.ts";
import type { Api, OldCredentials } from "../vault/api.ts";
import { OpenAccount, Refused } from "./OpenAccount.ts";

/** Whether the old account is still there; one that cannot be asked counts as there. */
const remains = (server: string, credentials: OldCredentials): Promise<boolean> =>
  readOldAccount(server, credentials).then(
    () => true,
    (error: unknown) => !(error instanceof ApiError && error.code === "wrong_credentials"),
  );

/**
 * The account of `credentials` in a new one of `api`'s key, which reads the same on a second opening. The old one stays
 * until `finish` deletes it, and that is for whoever has kept the new key: nothing else leads back to the account then.
 * `finish` tells whether it is gone; one that changed since it was read stays. Where it is shared, the others' logins and
 * what the server keeps for them end with it, so that needs `withMembers`; else `has_members` is thrown.
 */
export async function move(
  api: Api,
  credentials: OldCredentials,
  withMembers = false,
): Promise<{ readonly account: OpenAccount; readonly finish: () => Promise<boolean> }> {
  const old = await readOldAccount(api.server, credentials);
  if (old.members > 0 && !withMembers) {
    throw new Refused("has_members");
  }
  return {
    account: await OpenAccount.moveIn(api, old),
    finish: () =>
      removeOldAccount(api.server, credentials, old.state).then(
        () => true,
        // the answer may be all that was lost
        async () => !(await remains(api.server, credentials)),
      ),
  };
}
