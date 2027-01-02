import type { ServerLink, SignIn } from "#/shared/api/zenmoney/storage.ts";

export type AqMoneySignIn = SignIn & { aqmoney: NonNullable<SignIn["aqmoney"]> };

/** An AqMoney sign-in as the server link of a ZenMoney session. */
export const linkOf = ({ token, aqmoney }: AqMoneySignIn): ServerLink => ({
  server: aqmoney.server,
  accessToken: token,
  refreshToken: aqmoney.refreshToken,
  expiresAt: aqmoney.expiresAt,
});
