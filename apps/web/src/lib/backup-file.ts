import { z } from "zod/mini";

// A backup file (Settings, Export) read back for Restore: checked at the boundary, and counted for the preview. The
// rows are checked by the server, which writes them through the same rules as a client's push.
const backupSchema = z.object({
  format: z.literal("aqmoney-backup"),
  version: z.literal(1),
  entities: z.record(z.string(), z.array(z.unknown())),
});

export interface BackupPreview {
  /** The file as the server takes it. */
  readonly file: z.infer<typeof backupSchema>;
  readonly accounts: number;
  readonly categories: number;
  readonly payees: number;
  readonly transactions: number;
}

/** The file's text as a preview, or undefined when it is not a backup this app can restore. */
export function readBackup(text: string): BackupPreview | undefined {
  const file = z.safeParse(
    backupSchema,
    (() => {
      try {
        return JSON.parse(text);
      } catch {
        return undefined;
      }
    })(),
  );
  if (!file.success) return undefined;
  const count = (name: string) => file.data.entities[name]?.length ?? 0;
  return {
    file: file.data,
    accounts: count("account"),
    categories: count("tag"),
    payees: count("merchant"),
    transactions: count("transaction"),
  };
}
