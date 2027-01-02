import { createQueryClient } from "@aqmoney/core/shared/query-client.ts";

/** The one the session belongs to (sessionFor in packages/core). */
export const queryClient = createQueryClient();
