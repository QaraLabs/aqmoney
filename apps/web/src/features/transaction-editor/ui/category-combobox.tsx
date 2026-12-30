import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { topCategoryOf } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * A searchable category, `Parent › Child` named: for an expense or income, the ones shown for that direction; or,
 * given `offered`, the ones it accepts (the targets of a merge).
 */
export function CategoryCombobox({
  ledger,
  income = false,
  offered,
  value,
  onValueChange,
  ...props
}: {
  ledger: Ledger;
  income?: boolean;
  /** Which categories to list, in place of the ones shown for `income`'s direction. */
  offered?: (tag: Tag) => boolean;
  /** Tag id, or '' for none. */
  value: string;
  onValueChange: (value: string) => void;
} & Omit<React.ComponentProps<typeof ComboboxInput>, "value" | "onChange">) {
  const locale = useSelector(localeAtom);
  const categories = useMemo(() => {
    const offers = offered ?? ((t: Tag) => !t.archive && (income ? t.showIncome : t.showOutcome));
    const visible = ledger.tags.filter((t) => t.id === value || offers(t));
    const label = (t: (typeof visible)[number]) => {
      const top = topCategoryOf(t, ledger.tagsById);
      return top.id === t.id ? t.title : `${top.title} › ${t.title}`;
    };
    return new Map(
      visible
        .map((t) => [t.id, label(t)] as const)
        .sort((a, b) => a[1].localeCompare(b[1], locale)),
    );
  }, [ledger, income, offered, value, locale]);

  return (
    <Combobox
      items={[...categories.keys()]}
      itemToStringLabel={(id: string) => categories.get(id) ?? ""}
      value={value || null}
      onValueChange={(next: string | null) => onValueChange(next ?? "")}
    >
      <ComboboxInput
        placeholder={m.editor_category_placeholder()}
        showClear={Boolean(value)}
        className="w-full"
        {...props}
      >
        {/* the chosen category's chip, as the open list shows it */}
        <CategoryAddon id={value} ledger={ledger} />
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(id: string) => {
            const tag = ledger.tagsById.get(id);
            return (
              <ComboboxItem key={id} value={id}>
                {tag && <CategoryMark tag={tag} ledger={ledger} />}
                <span>
                  {categories.get(id)}
                  {tag?.archive && ` · ${m.accounts_archived()}`}
                </span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** A category's 32px chip in its colour, in the category field and its list. */
function CategoryMark({ tag, ledger }: { tag: Tag; ledger: Ledger }) {
  return (
    <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  );
}

/** The chosen category's chip at the start of the category field, or nothing before a choice. */
function CategoryAddon({ id, ledger }: { id: string; ledger: Ledger }) {
  const tag = ledger.tagsById.get(id);
  if (!tag) {
    return null;
  }
  return (
    <InputGroupAddon className="pl-1">
      <CategoryMark tag={tag} ledger={ledger} />
    </InputGroupAddon>
  );
}
