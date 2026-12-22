// Bank sync, ours and not ZenMoney's: /v1/banks/* on an AqMoney server (docs/operations/server.md).
import { z } from "zod/mini";

import { AqMoneyError, call, type CallOptions } from "./account.ts";

const preference = z.object({
  key: z.string(),
  kind: z.enum(["text", "list", "checkbox"]),
  title: z.string(),
  message: z.optional(z.string()),
  required: z.boolean(),
  inputType: z.optional(z.string()),
  default: z.optional(z.string()),
  options: z.optional(z.array(z.object({ label: z.string(), value: z.string() }))),
});
export type BankPreference = z.infer<typeof preference>;

const plugin = z.object({
  id: z.string(),
  description: z.string(),
  /** ZenMoney's id of the bank, which its logo and name go by. */
  company: z.nullable(z.number()),
  preferences: z.nullable(z.array(preference)),
});
export type BankPlugin = z.infer<typeof plugin>;

const connection = z.object({
  id: z.string(),
  plugin: z.string(),
  lastSync: z.nullable(z.number()),
  auto: z.boolean(),
});
export type BankConnection = z.infer<typeof connection>;

const count = z.int();
const job = z.object({
  id: z.string(),
  state: z.enum(["running", "input", "done", "failed"]),
  prompt: z.optional(z.object({ id: z.number(), message: z.string(), inputType: z.string() })),
  error: z.optional(z.object({ message: z.string() })),
  summary: z.optional(
    z.object({ transactionsCreated: count, transactionsUpdated: count, duplicates: count }),
  ),
});
export type BankJob = z.infer<typeof job>;

/** Every call goes through `options.fetch`, which signs it. Only the main user's are answered. */
export function banksApi(server: string, options: Pick<CallOptions, "fetch">) {
  const url = `${server}/v1/banks`;
  const read = async <T>(
    schema: z.ZodMiniType<T>,
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<T> => {
    const parsed = schema.safeParse(await call(method, `${url}${path}`, body, options));
    if (!parsed.success) throw new AqMoneyError(502, null);
    return parsed.data;
  };
  return {
    plugins: () => read(z.array(plugin), "GET", "/plugins"),
    connections: () => read(z.array(connection), "GET", "/connections"),
    connect: (id: string, preferences: Record<string, string | boolean>) =>
      read(connection, "POST", "/connections", { plugin: id, preferences }),
    disconnect: async (id: string): Promise<void> => {
      await call("DELETE", `${url}/connections/${id}`, undefined, options);
    },
    setAuto: async (id: string, auto: boolean): Promise<void> => {
      await call("PATCH", `${url}/connections/${id}`, { auto }, options);
    },
    sync: (id: string) => read(job, "POST", `/connections/${id}/sync`),
    job: (id: string) => read(job, "GET", `/jobs/${id}`),
    answer: async (id: string, promptId: number, value: string | null): Promise<void> => {
      await call("POST", `${url}/jobs/${id}/input`, { promptId, value }, options);
    },
  };
}
export type BanksApi = ReturnType<typeof banksApi>;
