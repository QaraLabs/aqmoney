import { GasPumpIcon, type Icon } from "@phosphor-icons/react";

import { topCategoryOf } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// ZenMoney names a category's icon by an id such as `1001_bunch_ingredients`. Its own artwork
// for the id comes first: it is the icon the user picked in ZenMoney. ZenMoney publishes no
// category icons itself; they are read from the Zerro submodule, which keeps them under ZenMoney's
// names (third_party/zenmoney-assets/zerro). Each file is one colour, drawn through a mask in the
// chip's colour.
// `?no-inline` keeps each a separate hashed file rather than a data URL in the bundle.
const ASSET_FILES = import.meta.glob<string>(
  "../../../../third_party/zenmoney-assets/zerro/src/6-shared/zenmoney-assets/categories/a*.svg",
  {
    query: "?no-inline",
    import: "default",
    eager: true,
  },
);

// The files are named `a<icon id>.svg`.
const ASSETS = new Map(
  Object.entries(ASSET_FILES).map(([path, url]) => [
    path.slice(path.lastIndexOf("/") + 2, -".svg".length),
    url,
  ]),
);

/** Every icon id with ZenMoney artwork, in ZenMoney's order (its ids group icons by theme): the icons to pick from. */
export const CATEGORY_ICON_IDS: readonly string[] = [...ASSETS.keys()].sort(
  (a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10) || a.localeCompare(b),
);

/** The URL of ZenMoney's own artwork for a category icon id, or undefined when there is none. */
export function categoryIconAsset(iconId: string | null): string | undefined {
  return iconId === null ? undefined : ASSETS.get(iconId);
}

// Our own reading as Phosphor icons of the ids ZenMoney's artwork lacks. An id with artwork never
// gets here, so only those ids are listed: each icon listed is code every screen with categories
// loads.
const ICONS: Readonly<Partial<Record<string, Icon>>> = {
  "3003_gas_station": GasPumpIcon,
};

/**
 * What a category's chip draws: ZenMoney's artwork for its icon id, else our Phosphor reading of
 * the id, first for the category and then for its parent. Undefined means the chip shows the
 * category's initial.
 */
export type CategoryGlyph =
  | { readonly kind: "asset"; readonly url: string }
  | { readonly kind: "icon"; readonly icon: Icon };

export function categoryGlyph(
  tag: Tag,
  tagsById: ReadonlyMap<string, Tag>,
): CategoryGlyph | undefined {
  for (const id of [tag.icon, topCategoryOf(tag, tagsById).icon]) {
    if (id === null) continue;
    const url = ASSETS.get(id);
    if (url !== undefined) return { kind: "asset", url };
    const icon = ICONS[id];
    if (icon !== undefined) return { kind: "icon", icon };
  }
  return undefined;
}
