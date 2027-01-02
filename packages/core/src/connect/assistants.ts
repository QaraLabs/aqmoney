// What the reader gives an AI assistant, for it to open their account on the server (docs/operations/assistants.md).

import { REPOSITORY } from "#/lib/repository.ts";

export const ASSISTANTS_GUIDE = `${REPOSITORY}/blob/main/docs/operations/assistants.md`;

/** Where the server of an account answers assistants. */
export const assistantsAddress = (server: string): string => `${server}/mcp`;

/** Connects Claude Code, for every project of the reader's. */
export const assistantCommand = (server: string, key: string): string =>
  `claude mcp add --transport http --scope user aqmoney ${assistantsAddress(server)} --header "Authorization: Bearer ${key}"`;
