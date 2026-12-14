import {
  CaretDownIcon,
  CaretUpIcon,
  CheckIcon,
  DotsThreeIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { cn } from "cn";
import { Fragment, useId, useMemo, useRef, useState } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "#/lib/category.ts";
import { fold } from "#/lib/transaction-query.ts";
import { buildTag, useSaveTag, type Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

import type { CategoryOption } from "../lib/options.ts";
import { offeredCategories } from "../lib/suggest.ts";

type OptionsById = ReadonlyMap<string, CategoryOption>;

/** How many categories sit beside All; a transaction with more than that shows all of its own. */
const OFFERED = 3;
/** The same for a phone's row of tiles. */
const OFFERED_TILES = 4;
/** Grid columns in the full visual category picker. */
const GRID_COLS = 4;

export interface RefundSwitchProps {
  readonly mode: "expense" | "income" | "refund";
  readonly onModeChange: (mode: "expense" | "income" | "refund") => void;
}

// The categories of an expense or an income: up to three pills, each a category's ZenMoney icon and
// its name, then All. They are the likeliest for what has been typed (`suggested`, lib/suggest.ts),
// then the list's own order while there is no history, and the chosen ones are always among them
// (ZenMoney keeps several on a transaction; the first is the category reports count it under).
// A pill is a toggle: a press picks its category, another drops it. While the pointer or the focus
// is on the row its order holds, so a pill never moves from under a press. On a phone they are four
// circles the width of the form, an icon over its name, the chosen one in its colour. All unfolds a visual
// 4-column icon grid (`CategoryBrowser`) with inline subcategory trays, quick category creation,
// and search.
export function EditorCategories({
  ledger,
  options,
  suggested,
  value,
  side,
  refundSwitch,
  tiles = false,
  onBrowse,
  onValueChange,
}: {
  ledger: Ledger;
  options: readonly CategoryOption[];
  /** Category ids, likeliest first. */
  suggested: readonly string[];
  value: readonly string[];
  /** Which side a newly created category belongs to. */
  side: "expense" | "income";
  /** Optional Expense / Refund (or Income / Refund) switch inside the category picker. */
  refundSwitch?: RefundSwitchProps;
  /** A phone's row: tiles in place of pills. */
  tiles?: boolean;
  /** All was opened: the grid needs the room. */
  onBrowse?: () => void;
  onValueChange: (value: string[]) => void;
}) {
  const byId = useMemo<OptionsById>(() => new Map(options.map((o) => [o.value, o])), [options]);
  const [browsing, setBrowsing] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const browserId = useId();
  const ranked = [
    ...new Set([...suggested, ...options.filter((o) => o.parent === null).map((o) => o.value)]),
  ];
  // the order the row had when the pointer or the focus came to it
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const pills = offeredCategories(
    (held ?? ranked).filter((id) => byId.has(id)),
    value.filter((id) => byId.has(id)),
    tiles ? OFFERED_TILES : OFFERED,
  );
  const hold = () => setHeld((current) => current ?? pills);
  const toggle = (id: string) =>
    onValueChange(value.includes(id) ? value.filter((other) => other !== id) : [...value, id]);
  const browse = (open: boolean) => {
    setBrowsing(open);
    if (open) onBrowse?.();
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label={m.editor_category()}
        className={tiles ? "grid grid-cols-5 gap-1" : "flex flex-wrap gap-1.5"}
        onPointerEnter={hold}
        onPointerLeave={(event) =>
          !event.currentTarget.contains(document.activeElement) && setHeld(null)
        }
        onFocus={hold}
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setHeld(null)}
      >
        {pills.map((id) => {
          const tag = ledger.tagsById.get(id);
          if (tiles)
            return (
              <button
                key={id}
                type="button"
                aria-pressed={value.includes(id)}
                aria-label={byId.get(id)?.label}
                className={circleTile}
                onClick={() => toggle(id)}
              >
                <span
                  className={circle}
                  // the chosen one takes its category's colour
                  style={
                    tag && value.includes(id)
                      ? {
                          color: categoryColor(tag, ledger.tagsById),
                          borderColor: categoryColor(tag, ledger.tagsById),
                        }
                      : undefined
                  }
                >
                  {tag && <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />}
                </span>
                <span className="w-full truncate">{byId.get(id)?.title}</span>
              </button>
            );
          return (
            <Toggle
              key={id}
              type="button"
              variant="outline"
              size="xs"
              pressed={value.includes(id)}
              aria-label={byId.get(id)?.label}
              className="max-w-full min-w-0"
              onPressedChange={() => toggle(id)}
            >
              {tag && (
                <span
                  data-icon="inline-start"
                  className="flex [&_[data-slot=icon-chip-mask]]:size-4"
                  style={{ color: categoryColor(tag, ledger.tagsById) }}
                >
                  <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
                </span>
              )}
              <span className="truncate">{byId.get(id)?.title}</span>
            </Toggle>
          );
        })}
        {tiles ? (
          <button
            ref={more}
            type="button"
            aria-label={m.editor_category_all()}
            aria-expanded={browsing}
            aria-controls={browsing ? browserId : undefined}
            className={circleTile}
            onClick={() => browse(!browsing)}
          >
            <span
              className={cn(circle, "border-transparent", browsing ? "bg-selected" : "bg-muted")}
            >
              <DotsThreeIcon />
            </span>
            <span className="w-full truncate">{m.editor_category_more()}</span>
          </button>
        ) : (
          <Toggle
            ref={more}
            type="button"
            variant="outline"
            size="xs"
            pressed={browsing}
            aria-label={m.editor_category_all()}
            aria-expanded={browsing}
            aria-controls={browsing ? browserId : undefined}
            onPressedChange={browse}
          >
            {m.editor_category_more()}
          </Toggle>
        )}
      </div>
      {browsing && (
        <CategoryBrowser
          id={browserId}
          ledger={ledger}
          options={options}
          byId={byId}
          value={value}
          side={side}
          refundSwitch={refundSwitch}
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

/** A phone's tile: an outlined circle with the category's icon, over its name. */
const circleTile =
  "flex min-w-0 flex-col items-center gap-1.5 text-center type-label font-normal text-foreground outline-none";
const circle =
  "flex size-14 shrink-0 items-center justify-center rounded-full border [&_[data-slot=icon-chip-mask]]:size-6 [&_svg]:size-6";

/** A tile: the chip over a one-line name, on the `selected` fill once its category is chosen. */
const tile = ({ chosen }: { chosen: boolean }) =>
  cn(
    "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center type-label transition-colors outline-none hover:bg-accent hover:text-foreground",
    chosen ? "bg-selected text-foreground" : "text-muted-foreground",
  );

function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

// Visual 4-column category grid unfolded under the quick tiles: optional Expense/Refund switch,
// instant search, rows of top-level category icon tiles whose subcategories unfold inline directly
// below their row, inline "+ Add" to create a category or subcategory on the spot, and a bottom
// bar of chosen category chips.
function CategoryBrowser({
  id,
  ledger,
  options,
  byId,
  value,
  side,
  refundSwitch,
  onValueChange,
  onClose,
}: {
  id: string;
  ledger: Ledger;
  options: readonly CategoryOption[];
  byId: OptionsById;
  value: readonly string[];
  side: "expense" | "income";
  refundSwitch?: RefundSwitchProps;
  onValueChange: (value: string[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<string | null>(() => {
    const first = value.length > 0 ? byId.get(value[0]) : undefined;
    if (!first) return null;
    const parentId = first.parent ?? first.value;
    return options.some((o) => o.parent === parentId) ? parentId : null;
  });
  const [creating, setCreating] = useState<{ parent: string | null } | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const saveTag = useSaveTag();
  // a phone's keyboard would cover the grid it opens over
  const finePointer = useMediaQuery("(pointer: fine)");

  const tops = useMemo(() => options.filter((o) => o.parent === null), [options]);
  const childrenMap = useMemo(() => {
    const map = new Map<string, CategoryOption[]>();
    for (const o of options) {
      if (o.parent === null) continue;
      const list = map.get(o.parent) ?? [];
      list.push(o);
      map.set(o.parent, list);
    }
    return map;
  }, [options]);

  const searching = query.trim() !== "";
  const matches = useMemo(() => {
    if (!searching) return [];
    const needle = fold(query);
    return options.filter((o) => fold(o.label).includes(needle));
  }, [searching, query, options]);

  const toggle = (categoryId: string) =>
    onValueChange(
      value.includes(categoryId)
        ? value.filter((other) => other !== categoryId)
        : [...value, categoryId],
    );

  // Append a sentinel for the top-level "+ Add" tile so it flows naturally in the 4-column grid.
  const topRows = useMemo(
    () =>
      chunk(
        [...tops.map((o) => ({ kind: "cat" as const, option: o })), { kind: "add" as const }],
        GRID_COLS,
      ),
    [tops],
  );

  const submitNew = () => {
    const trimmed = newTitle.trim();
    if (!trimmed || !creating) return;
    const created = buildTag(
      {
        title: trimmed,
        parent: creating.parent,
        income: side === "income",
        expense: side === "expense",
      },
      { user: ledger.user.id },
    );
    saveTag.mutate(created, {
      onSuccess: () => {
        onValueChange([...value, created.id]);
        setCreating(null);
        setNewTitle("");
      },
      onError: () => {
        toast.add({ title: m.editor_category_save_failed(), type: "error" });
      },
    });
  };

  const refundSegments =
    refundSwitch &&
    (refundSwitch.mode === "income"
      ? (["income", "refund"] as const)
      : (["expense", "refund"] as const));

  return (
    <div id={id} className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-2">
      {refundSwitch && refundSegments && (
        <SegmentedControl
          aria-label={m.editor_refund()}
          size="sm"
          values={refundSegments}
          value={refundSwitch.mode}
          onValueChange={refundSwitch.onModeChange}
          className="w-full *:flex-1"
        >
          <ToggleGroupItem value={refundSegments[0]}>
            {refundSegments[0] === "income" ? m.editor_income() : m.editor_expense()}
          </ToggleGroupItem>
          <ToggleGroupItem value="refund">{m.editor_refund_short()}</ToggleGroupItem>
        </SegmentedControl>
      )}

      <InputGroup variant="filled">
        <InputGroupAddon>
          <MagnifyingGlassIcon />
        </InputGroupAddon>
        <InputGroupInput
          placeholder={m.editor_category_search()}
          aria-label={m.editor_category_search()}
          autoFocus={finePointer}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              if (query) setQuery("");
              else onClose();
            } else if (event.key === "Enter" && searching && matches[0]) {
              event.preventDefault();
              toggle(matches[0].value);
            }
          }}
        />
        {query && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              size="icon-xs"
              aria-label={m.combobox_clear()}
              onClick={() => setQuery("")}
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      {searching ? (
        <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
          {matches.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {m.editor_category_empty()}
            </p>
          ) : (
            matches.map((option) => {
              const tag = ledger.tagsById.get(option.value);
              const chosen = value.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={chosen}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left type-body transition-colors outline-none hover:bg-accent",
                    chosen && "bg-selected",
                  )}
                  onClick={() => toggle(option.value)}
                >
                  {tag && <CategoryMark tag={tag} ledger={ledger} size="sm" />}
                  <span className="min-w-0 flex-1 truncate">
                    {option.label}
                    {tag?.archive && <span className="text-faint"> · {m.accounts_archived()}</span>}
                  </span>
                  {chosen && <CheckIcon className="size-4 shrink-0 text-foreground" />}
                </button>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {topRows.map((row, rowIndex) => {
            const expandedInRow = row.find(
              (cell) => cell.kind === "cat" && cell.option.value === shown,
            );
            const expandedParent =
              expandedInRow && expandedInRow.kind === "cat" ? expandedInRow.option : null;
            const expandedChildren = expandedParent
              ? (childrenMap.get(expandedParent.value) ?? [])
              : [];

            return (
              <Fragment key={rowIndex}>
                <div className="grid grid-cols-4 gap-1">
                  {row.map((cell) => {
                    if (cell.kind === "add") {
                      const active = creating !== null && creating.parent === null;
                      return (
                        <button
                          key="add-top"
                          type="button"
                          aria-pressed={active}
                          className={tile({ chosen: active })}
                          onClick={() => {
                            setCreating(active ? null : { parent: null });
                            setNewTitle("");
                          }}
                        >
                          <IconChip>
                            <PlusIcon />
                          </IconChip>
                          <span className="w-full truncate">{m.editor_category_add()}</span>
                        </button>
                      );
                    }
                    const { option } = cell;
                    const tag = ledger.tagsById.get(option.value);
                    const children = childrenMap.get(option.value) ?? [];
                    const hasKids = children.length > 0;
                    const isExpanded = shown === option.value;
                    const childSelected = children.some((c) => value.includes(c.value));
                    const chosen = value.includes(option.value) || (hasKids && childSelected);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={hasKids ? isExpanded : chosen}
                        aria-expanded={hasKids ? isExpanded : undefined}
                        aria-label={option.label}
                        className={tile({ chosen: isExpanded || chosen })}
                        onClick={() => {
                          if (hasKids) {
                            setShown(isExpanded ? null : option.value);
                            setCreating(null);
                          } else {
                            toggle(option.value);
                          }
                        }}
                      >
                        <span className="relative inline-flex">
                          {tag && <CategoryMark tag={tag} ledger={ledger} size="default" />}
                          {hasKids && (
                            <span
                              aria-hidden
                              className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground"
                            >
                              {isExpanded ? (
                                <CaretUpIcon className="size-2.5" weight="bold" />
                              ) : (
                                <CaretDownIcon className="size-2.5" weight="bold" />
                              )}
                            </span>
                          )}
                        </span>
                        <span className="w-full truncate">{option.title}</span>
                      </button>
                    );
                  })}
                </div>

                {expandedParent && (
                  <div className="flex flex-col gap-2 rounded-2xl bg-muted p-2">
                    <div className="grid grid-cols-4 gap-1">
                      {[expandedParent, ...expandedChildren].map((sub) => {
                        const tag = ledger.tagsById.get(sub.value);
                        const chosen = value.includes(sub.value);
                        return (
                          <button
                            key={sub.value}
                            type="button"
                            aria-pressed={chosen}
                            aria-label={sub.label}
                            className={tile({ chosen })}
                            onClick={() => toggle(sub.value)}
                          >
                            {tag && <CategoryMark tag={tag} ledger={ledger} size="default" />}
                            <span className="w-full truncate">{sub.title}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        aria-pressed={creating?.parent === expandedParent.value}
                        className={tile({ chosen: creating?.parent === expandedParent.value })}
                        onClick={() => {
                          setCreating(
                            creating?.parent === expandedParent.value
                              ? null
                              : { parent: expandedParent.value },
                          );
                          setNewTitle("");
                        }}
                      >
                        <IconChip>
                          <PlusIcon />
                        </IconChip>
                        <span className="w-full truncate">{m.editor_category_add()}</span>
                      </button>
                    </div>

                    {creating && creating.parent === expandedParent.value && (
                      <InlineCreateCategory
                        placeholder={m.editor_category_new_sub_placeholder()}
                        value={newTitle}
                        pending={saveTag.isPending}
                        onChange={setNewTitle}
                        onSubmit={submitNew}
                        onCancel={() => {
                          setCreating(null);
                          setNewTitle("");
                        }}
                      />
                    )}
                  </div>
                )}
              </Fragment>
            );
          })}

          {creating && creating.parent === null && (
            <div className="rounded-2xl bg-muted p-2">
              <InlineCreateCategory
                placeholder={m.editor_category_new_placeholder()}
                value={newTitle}
                pending={saveTag.isPending}
                onChange={setNewTitle}
                onSubmit={submitNew}
                onCancel={() => {
                  setCreating(null);
                  setNewTitle("");
                }}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {value.map((categoryId) => {
            const tag = ledger.tagsById.get(categoryId);
            const opt = byId.get(categoryId);
            if (!opt) return null;
            return (
              <span
                key={categoryId}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-selected py-1 pr-1.5 pl-2.5 type-label text-foreground"
              >
                {tag && (
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: categoryColor(tag, ledger.tagsById) }}
                  />
                )}
                <span className="truncate">{opt.title}</span>
                <button
                  type="button"
                  aria-label={m.combobox_clear()}
                  className="inline-flex size-4 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => toggle(categoryId)}
                >
                  <XIcon className="size-3" />
                </button>
              </span>
            );
          })}
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={onClose}>
          <CheckIcon data-icon="inline-start" />
          {m.editor_category_done()}
        </Button>
      </div>
    </div>
  );
}

function InlineCreateCategory({
  placeholder,
  value,
  pending,
  onChange,
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  value: string;
  pending: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Input
        autoFocus
        placeholder={placeholder}
        value={value}
        disabled={pending}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          } else if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
        }}
        className="h-8 flex-1"
      />
      <Button
        type="button"
        size="icon-sm"
        disabled={pending || !value.trim()}
        aria-label={m.editor_category_add()}
        onClick={onSubmit}
      >
        <CheckIcon />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="quiet"
        aria-label={m.cancel()}
        onClick={onCancel}
      >
        <XIcon />
      </Button>
    </div>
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
