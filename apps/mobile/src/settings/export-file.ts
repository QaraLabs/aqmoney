import { Directory, File, Paths } from "expo-file-system";
import type { FileWriteOptions } from "expo-file-system";
import { shareAsync } from "expo-sharing";

const folder = new Directory(Paths.cache, "exports");

/** Deletes a file left when the app was closed with the share sheet open. */
export function sweepExports() {
  if (folder.exists) {
    folder.delete();
  }
}

/** Offers a file to save or send. It holds finance data, so no copy of it stays behind. */
export async function exportFile(
  name: string,
  content: string | Uint8Array,
  mimeType: string,
  options?: FileWriteOptions,
) {
  sweepExports();
  folder.create();
  const file = new File(folder, name);
  file.create({ overwrite: true });
  try {
    file.write(content, options);
    await shareAsync(file.uri, {
      mimeType,
      UTI: mimeType === "image/png" ? "public.png" : undefined,
    });
  } finally {
    file.delete();
  }
}
