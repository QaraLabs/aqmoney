// ZenMoney's bank logos, keyed by `account.company`. The API sends only the company id, so the
// logo is the icon of the institution whose folder carries it: `<name>_<companyId>-<cc>/icon.svg`
// in the zenmoney/banks submodule (third_party/zenmoney-assets/banks). Nothing is copied here.
//
// `?no-inline` keeps every logo a separate hashed file under the app's base path: most are under
// Vite's inline limit and would otherwise land in the bundle as data URLs. The bundle carries only
// the id → URL map, and a browser fetches the logos it shows.
const files = import.meta.glob<string>(
  "../../../../third_party/zenmoney-assets/banks/banks/*/icon.svg",
  {
    query: "?no-inline",
    import: "default",
    eager: true,
  },
);

const logos = new Map<number, string>();
for (const [path, url] of Object.entries(files)) {
  const id = /_(\d+)-[^/]+\/icon\.svg$/.exec(path)?.[1];
  if (id !== undefined) logos.set(Number(id), url);
}

/** The URL of the bank's logo for a ZenMoney company id, or undefined when there is none. */
export function bankLogoUrl(companyId: number | null): string | undefined {
  return companyId === null ? undefined : logos.get(companyId);
}
