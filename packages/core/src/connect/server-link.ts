import { platform } from "#/platform.ts";
import { LocalData } from "#/shared/api/zenmoney/storage.ts";
import type { ServerLink, SignIn } from "#/shared/api/zenmoney/storage.ts";
import { deviceSettingsSync } from "#/shared/settings-sync/settings.ts";

export type AqMoneySignIn = SignIn & { aqmoney: NonNullable<SignIn["aqmoney"]> };

/** An AqMoney sign-in as the server link of a ZenMoney session. */
export const linkOf = ({ token, aqmoney }: AqMoneySignIn): ServerLink => ({
  server: aqmoney.server,
  accessToken: token,
  refreshToken: aqmoney.refreshToken,
  expiresAt: aqmoney.expiresAt,
});

/** Connects the ZenMoney sign-in kept on this device to the server, for syncing. */
export async function connectForSync(link: ServerLink): Promise<void> {
  const stored = platform.storage && (await LocalData.open(platform.storage()));
  if (!stored || stored.aqmoney) {
    throw new Error("No ZenMoney sign-in on this device");
  }
  await stored.data.writeLink(link);
  deviceSettingsSync().reset();
}
