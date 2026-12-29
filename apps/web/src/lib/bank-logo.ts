// ZenMoney's bank logos, keyed by `account.company`. The API sends only the company id, so the
// logo is the icon of the institution whose folder carries it: `<name>_<companyId>-<cc>/icon.svg`
// in the zenmoney/banks submodule (contrib/banks). Nothing is copied here.
//
// `?no-inline` keeps every logo a separate hashed file under the app's base path: most are under
// Vite's inline limit and would otherwise land in the bundle as data URLs. The bundle carries only
// the id → URL map, and a browser fetches the logos it shows.
const files = import.meta.glob<string>("../../../../contrib/banks/banks/*/icon.svg", {
  query: "?no-inline",
  import: "default",
  eager: true,
});

const logos = new Map<number, string>();
const banks: Array<{ id: number; name: string; country: string }> = [];
for (const [path, url] of Object.entries(files)) {
  const [, name, id, country] = /\/([^/]+)_(\d+)-([^/]+)\/icon\.svg$/.exec(path) ?? [];
  if (!name || !id || !country) {
    continue;
  }
  logos.set(Number(id), url);
  banks.push({ id: Number(id), name, country: country.toUpperCase() });
}

export const banksWithLogos = banks.sort((a, b) => a.name.localeCompare(b.name));

/** A manual account can identify its institution by name or by its deposit product. */
export function namedBankLogo(title: string, type: string): number | null {
  if (type === "deposit" && /^депозит\s+["«]копилка["»]$/i.test(title.trim())) {
    return 15_492;
  }
  const [prefix] = title.split(" — ", 2);
  if (!prefix || prefix === title) {
    return null;
  }
  const name = prefix.toLowerCase();
  if (name === "freedom") {
    return 15_492;
  }
  const matches = banksWithLogos.filter((bank) => bank.name.toLowerCase() === name);
  return matches.length === 1 ? (matches[0]?.id ?? null) : null;
}

/** The URL of the bank's logo for a ZenMoney company id, or undefined when there is none. */
export function bankLogoUrl(companyId: number | null): string | undefined {
  return companyId === null ? undefined : logos.get(companyId);
}
