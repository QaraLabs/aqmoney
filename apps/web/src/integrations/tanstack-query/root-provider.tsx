import { createQueryClient } from "@aqmoney/core/shared/query-client.ts";

export const getContext = () => ({ queryClient: createQueryClient() });
