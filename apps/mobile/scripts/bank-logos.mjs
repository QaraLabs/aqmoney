// Copies ZenMoney's bank logos out of the contrib/banks submodule under names Metro can bundle (its folders are named
// in Cyrillic), and writes the map from a company id to its file. Each file is loaded when it is first shown.
// Without the submodule the map is empty and accounts show their plain icons.
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = path.resolve(root, "../../contrib/banks/banks");
const target = path.join(root, "assets/banks");

const folders = existsSync(source) ? await readdir(source) : [];
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

const banks = [];
for (const folder of folders) {
  const [, name, id, country] = /^(.+)_(\d+)-([^/]+)$/.exec(folder) ?? [];
  const icon = path.join(source, folder, "icon.svg");
  if (id && existsSync(icon)) {
    banks.push({ id: Number(id), name, country: country.toUpperCase(), icon });
  }
}
banks.sort((a, b) => a.id - b.id);
await Promise.all(banks.map(({ id, icon }) => copyFile(icon, path.join(target, `${id}.svg`))));

await writeFile(
  path.join(root, "src/lib/bank-logos.gen.ts"),
  `// Written by scripts/bank-logos.mjs.
export const bankNames: ReadonlyArray<readonly [id: number, name: string, country: string]> = [
${banks.map(({ id, name, country }) => `  [${id}, ${JSON.stringify(name)}, ${JSON.stringify(country)}],`).join("\n")}
];

export const bankFiles: Record<number, () => number> = {
${banks.map(({ id }) => `  ${id}: () => require("../../assets/banks/${id}.svg") as number,`).join("\n")}
};
`,
);
