import { IoBan, IoColorWand } from "react-icons/io5";
import { cn } from "cn";

import { CategoryIcon } from "#/components/category-glyph.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { CATEGORY_COLORS, tagColor } from "@aqmoney/core/lib/category.ts";
import { CATEGORY_ICON_IDS } from "@aqmoney/core/lib/category-icon.ts";
import { categoryIcon } from "#/lib/category-icon.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// How a category looks, picked from what ZenMoney offers: one of its icons (as the
// app draws them, category-icon.ts) and a colour. Each is a single choice that may be empty, laid out
// as a wrapping grid of one-control squares; Tab reaches the grid, the arrows move through it, and
// Enter or Space picks. The chosen square sits on `selected`.

const NONE = "none";

/**
 * A category icon: a button showing the chosen icon that opens the grid of every icon, with "No
 * icon" first. `color` paints the icons as the category's chip will.
 */
function CategoryIconPicker({
  id,
  value,
  onValueChange,
  color,
  className,
}: {
  id?: string;
  /** A ZenMoney icon id, or null for none. */
  value: string | null;
  onValueChange: (value: string | null) => void;
  color: string;
  className?: string;
}) {
  const chosen = categoryIcon(value);
  // another client may have saved an id whose glyph is offered under another one
  const pressed = CATEGORY_ICON_IDS.find((id) => categoryIcon(id) === chosen) ?? NONE;
  // the runtime value: the category's colour, read by the icons below
  const paint: React.CSSProperties & { "--chip": string } = { "--chip": color };
  return (
    <Popover>
      <PopoverTrigger
        render={<Button id={id} type="button" variant="outline" className={className} />}
      >
        <span className="flex size-5 items-center justify-center text-(--chip)" style={paint}>
          {chosen ? <CategoryIcon icon={value} className="size-5" /> : <IoBan />}
        </span>
        {m.category_icon_choose()}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-2">
        <ToggleGroup
          aria-label={m.category_icon()}
          size="icon"
          spacing={1}
          className="max-h-72 w-full flex-wrap overflow-y-auto p-1"
          style={paint}
          value={[pressed]}
          // pressing the chosen icon again would empty the group: it stays chosen
          onValueChange={([picked]) => {
            if (picked !== undefined) {
              onValueChange(picked === NONE ? null : picked);
            }
          }}
        >
          <ToggleGroupItem value={NONE} aria-label={m.category_icon_none()}>
            <IoBan className="size-5" />
          </ToggleGroupItem>
          {CATEGORY_ICON_IDS.map((icon, index) => (
            <ToggleGroupItem
              key={icon}
              value={icon}
              aria-label={m.category_icon_option({ number: index + 1 })}
              className="text-(--chip) aria-pressed:text-(--chip)"
            >
              <CategoryIcon icon={icon} className="size-5" />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </PopoverContent>
    </Popover>
  );
}

/**
 * A category colour: "Automatic" (the parent's colour, else one of the app's, shown as `auto`),
 * then ZenMoney colours. A colour the category already has from another client and that is not
 * among them is offered first, so opening and saving never changes it.
 */
function CategoryColorPicker({
  value,
  onValueChange,
  auto,
  className,
  ...props
}: {
  /** RGB, or null for automatic. */
  value: number | null;
  onValueChange: (value: number | null) => void;
  /** What automatic resolves to now, as a CSS colour. */
  auto: string;
  className?: string;
} & Pick<React.ComponentProps<"div">, "aria-labelledby" | "aria-label">) {
  const colors =
    value === null || CATEGORY_COLORS.includes(value)
      ? CATEGORY_COLORS
      : [value, ...CATEGORY_COLORS];
  const current = value === null ? NONE : String(value);
  return (
    <ToggleGroup
      size="icon"
      spacing={1}
      className={cn("flex-wrap", className)}
      value={[current]}
      onValueChange={([picked]) => {
        if (picked !== undefined) {
          onValueChange(picked === NONE ? null : Number(picked));
        }
      }}
      {...props}
    >
      <ToggleGroupItem
        value={NONE}
        aria-label={m.category_color_auto()}
        title={m.category_color_auto()}
      >
        <IoColorWand className="size-6" style={{ color: auto }} />
      </ToggleGroupItem>
      {colors.map((rgb, index) => (
        <ToggleGroupItem
          key={rgb}
          value={String(rgb)}
          aria-label={m.category_color_option({ number: index + 1 })}
        >
          <span className="size-6 rounded-full" style={{ backgroundColor: tagColor(rgb) }} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export { CategoryColorPicker, CategoryIconPicker };
