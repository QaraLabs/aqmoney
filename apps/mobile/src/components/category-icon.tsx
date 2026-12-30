import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryGlyphName } from "@aqmoney/core/lib/category-icon.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

import { useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

export const ICON = 22;
/** From a row's icon to its text. */
export const ICON_GAP = 14;

/** A category's icon without a disc, or the first letter of its name. */
export function CategoryIcon({ tag, ledger, color }: { tag: Tag; ledger: Ledger; color?: string }) {
  const theme = useTheme();
  const icon = categoryGlyphName(tag, ledger.tagsById);
  return icon ? (
    <Icon name={icon} size={ICON} color={color ?? theme.text} />
  ) : (
    <AppText
      weight="semibold"
      center
      accessibilityElementsHidden
      style={[{ width: ICON }, color !== undefined && { color }]}
    >
      {tag.title.trim().charAt(0).toLocaleUpperCase()}
    </AppText>
  );
}
