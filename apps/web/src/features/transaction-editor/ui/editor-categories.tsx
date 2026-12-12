import { CaretRightIcon, DotsThreeIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import { useId, useMemo, useRef, useState } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import {
  Combobox,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxFilteredItems,
} from "#/components/ui/combobox.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "#/lib/category.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

import type { CategoryOption } from "../lib/options.ts";

type OptionsById = ReadonlyMap<string, CategoryOption>;

/** How many categories sit beside More; a transaction with more than that shows all of its own. */
const TILES = 4;

// The categories of an expense or an income, under its amount: a row of tiles, each a category's
// ZenMoney icon over its name, then More. The chosen ones come first (ZenMoney keeps several on a
// transaction; the first is the category reports count it under), then the likeliest for what has
// been typed (`suggested`, lib/suggest.ts), then the list's own order while there is no history.
// A tile is a toggle: a press picks its category, another drops it. More unfolds the whole list
// under the tiles (`CategoryBrowser`), to find one that is not on a tile or to pick several.
export function EditorCategories({
  ledger,
  options,
  suggested,
  value,
  onValueChange,
}: {
  ledger: Ledger;
  options: readonly CategoryOption[];
  /** Category ids, likeliest first. */
  suggested: readonly string[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
}) {
  const byId = useMemo<OptionsById>(() => new Map(options.map((o) => [o.value, o])), [options]);
  const [browsing, setBrowsing] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const browserId = useId();
  const tiles = [
    ...new Set([
      ...value,
      ...suggested,
      ...options.filter((o) => o.parent === null).map((o) => o.value),
    ]),
  ]
    .filter((id) => byId.has(id))
    .slice(0, Math.max(TILES, value.length));
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-5 gap-1">
        {tiles.map((id) => {
          const tag = ledger.tagsById.get(id);
          const chosen = value.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={chosen}
              aria-label={byId.get(id)?.label}
              className={tile({ chosen })}
              onClick={() =>
                onValueChange(chosen ? value.filter((other) => other !== id) : [...value, id])
              }
            >
              {tag && <CategoryMark tag={tag} ledger={ledger} size="default" />}
              <span className="w-full truncate">{byId.get(id)?.title}</span>
            </button>
          );
        })}
        <button
          ref={more}
          type="button"
          aria-label={m.editor_category_all()}
          aria-expanded={browsing}
          aria-controls={browsing ? browserId : undefined}
          className={tile({ chosen: browsing })}
          onClick={() => setBrowsing((open) => !open)}
        >
          <IconChip>
            <DotsThreeIcon />
          </IconChip>
          <span className="w-full truncate">{m.editor_category_more()}</span>
        </button>
      </div>
      {browsing && (
        <CategoryBrowser
          id={browserId}
          ledger={ledger}
          options={options}
          byId={byId}
          value={value}
          onValueChange={onValueChange}
          onClose={() => {
            setBrowsing(false);
            more.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** A tile: the chip over a one-line name, on the `selected` fill once its category is chosen. */
const tile = ({ chosen }: { chosen: boolean }) =>
  cn(
    "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center type-label transition-colors outline-none hover:bg-accent hover:text-foreground",
    chosen ? "bg-selected text-foreground" : "text-muted-foreground",
  );

// Every category, unfolded in place under the tiles: a search field, then the categories on the
// left and, on the right, the subcategories of the one under the pointer or the arrow keys (the
// one shown first is the first chosen one's). One list for the keyboard: the arrows run down the
// categories and on into the subcategories shown. A press picks a row or drops it. A category
// with subcategories that is not the one shown only shows them, so on a touch screen, where
// nothing hovers, the first tap opens it and the next picks it. While a search is typed, the
// columns give way to one list of what matches, a subcategory by its "Food › Groceries" label.
function CategoryBrowser({
  id,
  ledger,
  options,
  byId,
  value,
  onValueChange,
  onClose,
}: {
  id: string;
  ledger: Ledger;
  options: readonly CategoryOption[];
  byId: OptionsById;
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<string | null>(() => {
    const first = value.length > 0 ? byId.get(value[0]) : undefined;
    return first ? (first.parent ?? first.value) : null;
  });
  // a phone's keyboard would cover the list it opens over
  const finePointer = useMediaQuery("(pointer: fine)");
  const tops = options.filter((o) => o.parent === null);
  const childrenOf = (parent: string | null) => options.filter((o) => o.parent === parent);
  const hasChildren = (category: string) => options.some((o) => o.parent === category);
  const subcategories = shown === null ? [] : childrenOf(shown);
  const searching = query.trim() !== "";
  // in the order they are drawn, as the keyboard walks them
  const items = searching
    ? options.map((o) => o.value)
    : [...tops, ...subcategories].map((o) => o.value);
  return (
    <div id={id} className="flex flex-col gap-1 rounded-2xl border p-1">
      <Combobox
        inline
        open
        multiple
        // Enter takes the first match of a search
        autoHighlight
        items={items}
        itemToStringLabel={(category: string) => byId.get(category)?.label ?? ""}
        value={[...value]}
        onValueChange={(next: string[]) => {
          const pressed =
            next.find((category) => !value.includes(category)) ??
            value.find((category) => !next.includes(category));
          if (pressed !== undefined && pressed !== shown && hasChildren(pressed)) {
            setShown(pressed);
            return;
          }
          onValueChange(next);
        }}
        onItemHighlighted={(category) => {
          if (category === undefined || searching) return;
          setShown(byId.get(category)?.parent ?? category);
        }}
        inputValue={query}
        onInputValueChange={setQuery}
      >
        <ComboboxInput
          variant="filled"
          showTrigger={false}
          placeholder={m.editor_category_search()}
          aria-label={m.editor_category_search()}
          autoFocus={finePointer}
          // Esc folds the list and stops there, short of the sheet, which it would close
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onClose();
          }}
        >
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
        </ComboboxInput>
        {searching ? (
          <SearchResults ledger={ledger} byId={byId} />
        ) : (
          <ComboboxList className="grid max-h-80 grid-cols-2 items-start gap-1">
            <ComboboxGroup>
              {tops.map((o) => (
                <CategoryItem
                  key={o.value}
                  ledger={ledger}
                  option={o}
                  label={o.label}
                  current={o.value === shown}
                  opens={hasChildren(o.value)}
                />
              ))}
            </ComboboxGroup>
            {/* stays in view while the categories beside it scroll */}
            <ComboboxGroup className="sticky top-0">
              {subcategories.map((o) => (
                <CategoryItem key={o.value} ledger={ledger} option={o} label={o.title} />
              ))}
            </ComboboxGroup>
          </ComboboxList>
        )}
      </Combobox>
    </div>
  );
}

/** What a search matches, in one column; a subcategory by its full label. */
function SearchResults({ ledger, byId }: { ledger: Ledger; byId: OptionsById }) {
  const found = useComboboxFilteredItems<string>();
  if (found.length === 0) {
    return (
      <p className="py-3 text-center text-sm text-muted-foreground">{m.editor_category_empty()}</p>
    );
  }
  return (
    <ComboboxList className="max-h-80">
      {(category: string) => {
        const option = byId.get(category);
        return (
          option && (
            <CategoryItem key={category} ledger={ledger} option={option} label={option.label} />
          )
        );
      }}
    </ComboboxList>
  );
}

/**
 * A row of the list: the category's chip and name, a check at the end once chosen. In the left
 * column a category with subcategories ends with a caret, and stays on the hover fill while its
 * subcategories are the ones shown.
 */
function CategoryItem({
  ledger,
  option,
  label,
  current = false,
  opens = false,
}: {
  ledger: Ledger;
  option: CategoryOption;
  label: string;
  current?: boolean;
  opens?: boolean;
}) {
  const tag = ledger.tagsById.get(option.value);
  return (
    <ComboboxItem value={option.value} current={current}>
      {tag && <CategoryMark tag={tag} ledger={ledger} />}
      <span className="min-w-0 flex-1 truncate">
        {label}
        {tag?.archive && <span className="text-faint"> · {m.accounts_archived()}</span>}
      </span>
      {opens && <CaretRightIcon className="text-muted-foreground" />}
    </ComboboxItem>
  );
}

/** A category's chip in its colour: 40px on a tile, 32px in the list. */
function CategoryMark({
  tag,
  ledger,
  size = "sm",
}: {
  tag: Tag;
  ledger: Ledger;
  size?: "default" | "sm";
}) {
  return (
    <IconChip size={size} color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  );
}
