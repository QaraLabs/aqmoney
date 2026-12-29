import { IoGitMerge, IoTrash } from "react-icons/io5";
import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CategoryColorPicker, CategoryIconPicker } from "#/components/category-pickers.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import {
  EditorSheet,
  EditorSheetBody,
  EditorSheetFooter,
  EditorSheetHeader,
} from "#/components/editor-sheet.tsx";
import { Gone } from "#/components/gone.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryColor, packTagColor, tagRgb } from "@aqmoney/core/lib/category.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import {
  buildTag,
  canMergeInto,
  childrenOf,
  planTagDeletion,
  useDeleteTag,
  useMergeTag,
  useSaveTag,
} from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Referrers } from "@aqmoney/core/shared/api/zenmoney/references.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { CategoryCombobox } from "#/features/transaction-editor/index.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const route = getRouteApi("/(app)/settings/categories/");

// The category editor (DESIGN.md, Categories and payees): name, parent, icon, colour, where it is
// offered and whether budgets count it; then Delete and Merge, each confirmed with what it does to
// the transactions that use the category.
export function CategoryEditor({ ledger }: { ledger: Ledger }) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  // A deleted or merged category disappears while its editor is still closing: close once.
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
  }, [open]);
  if (!open) {
    return null;
  }

  const close = () => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    void navigate({ search: (prev) => ({ ...prev, open: undefined }) });
  };
  const tag = open === "new" ? undefined : ledger.tagsById.get(open);
  // an old link, or a category deleted on another device: the list is what the reader sees next
  if (open !== "new" && !tag) {
    return <Gone onClose={close} />;
  }
  return (
    <EditorSheet onClose={close}>
      {/* a new key per opened category starts the form afresh */}
      <CategoryForm key={open} ledger={ledger} tag={tag} onClose={close} />
    </EditorSheet>
  );
}

interface Values {
  title: string;
  /** '' for a top-level category. */
  parent: string;
  icon: string | null;
  /** RGB, or null for automatic. */
  color: number | null;
  showOutcome: boolean;
  showIncome: boolean;
  budgetOutcome: boolean;
  budgetIncome: boolean;
}

type SwitchName = "showOutcome" | "showIncome" | "budgetOutcome" | "budgetIncome";

const switchLabel: Record<SwitchName, () => string> = {
  showOutcome: m.category_offer_expense,
  showIncome: m.category_offer_income,
  budgetOutcome: m.category_budget_expense,
  budgetIncome: m.category_budget_income,
};

/** An on/off setting: its label, and the switch at the row's end. */
function SwitchRow({
  name,
  checked,
  onCheckedChange,
}: {
  name: SwitchName;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal" className="justify-between">
      <FieldLabel htmlFor={`category-${name}`}>{switchLabel[name]()}</FieldLabel>
      <Switch id={`category-${name}`} checked={checked} onCheckedChange={onCheckedChange} />
    </Field>
  );
}

function CategoryForm({
  ledger,
  tag,
  onClose,
}: {
  ledger: Ledger;
  tag: Tag | undefined;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  const caps = useShortcutCaps();
  const save = useSaveTag();
  // a new category starts as ZenMoney's own do: an expense category, counted in the budget
  // the form is keyed by what it opened; later data changes must not reset it
  const [base] = useState(() => tag ?? buildTag({ title: "" }, { user: ledger.user.id }));
  const hasChildren = childrenOf(base, ledger.tags).length > 0;

  const defaultValues: Values = {
    title: base.title,
    parent: base.parent ?? "",
    icon: base.icon,
    color: tagRgb(base.color),
    showOutcome: base.showOutcome,
    showIncome: base.showIncome,
    budgetOutcome: base.budgetOutcome,
    budgetIncome: base.budgetIncome,
  };
  const form = useForm({
    defaultValues,
    onSubmit: ({ value }) => {
      const row: Tag = {
        ...base,
        title: value.title.trim(),
        parent: value.parent || null,
        icon: value.icon,
        // a colour left as it was keeps the exact value another client wrote
        color:
          value.color === tagRgb(base.color)
            ? base.color
            : value.color === null
              ? null
              : packTagColor(value.color),
        showOutcome: value.showOutcome,
        showIncome: value.showIncome,
        budgetOutcome: value.budgetOutcome,
        budgetIncome: value.budgetIncome,
      };
      // saved here at once; ZenMoney is told in the background, and a refusal undoes it here too
      save.mutate(row, {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      });
      onClose();
    },
  });

  useHotkey(shortcuts.save, () => void form.handleSubmit());

  const values = useStore(form.store, (state) => state.values);
  // the chip as it will look, parent's icon and colour included
  const preview: Tag = {
    ...base,
    title: values.title,
    parent: values.parent || null,
    icon: values.icon,
    color: values.color === null ? null : packTagColor(values.color),
  };
  const autoColor = categoryColor({ ...preview, color: null }, ledger.tagsById);

  const parents = useMemo(
    () =>
      ledger.tags
        .filter(
          (t) => t.parent === null && t.id !== base.id && (!t.archive || t.id === base.parent),
        )
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [ledger.tags, base.id, base.parent, locale],
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      aria-label={tag ? m.category_edit() : m.categories_new()}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <EditorSheetHeader onClose={onClose}>
        {tag ? m.category_edit() : m.categories_new()}
      </EditorSheetHeader>
      <EditorSheetBody>
        <FieldGroup className="gap-5">
          <form.Field
            name="title"
            validators={{
              onSubmit: ({ value }) => (value.trim() ? undefined : m.name_required()),
            }}
          >
            {(field) => {
              const error = field.state.meta.errors.find((e) => typeof e === "string");
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor="category-title">{m.name_label()}</FieldLabel>
                  <div className="flex items-center gap-3">
                    <IconChip color={categoryColor(preview, ledger.tagsById)}>
                      <CategoryGlyph
                        tag={preview}
                        tagsById={ledger.tagsById}
                        label={values.title || "?"}
                      />
                    </IconChip>
                    <Input
                      id="category-title"
                      autoFocus={!tag}
                      autoComplete="off"
                      className="flex-1"
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                    />
                  </div>
                  {error ? <FieldError>{error}</FieldError> : null}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="parent">
            {(field) => (
              <Field data-disabled={hasChildren || undefined}>
                <FieldLabel htmlFor="category-parent">{m.category_parent()}</FieldLabel>
                <Select
                  items={[
                    { value: "", label: m.category_parent_none() },
                    ...parents.map((t) => ({ value: t.id, label: t.title })),
                  ]}
                  value={field.state.value}
                  onValueChange={(next: string | null) => field.handleChange(next ?? "")}
                  disabled={hasChildren}
                >
                  <SelectTrigger id="category-parent" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      <SelectItem value="">{m.category_parent_none()}</SelectItem>
                      {parents.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          <IconChip size="sm" color={categoryColor(t, ledger.tagsById)}>
                            <CategoryGlyph tag={t} tagsById={ledger.tagsById} label={t.title} />
                          </IconChip>
                          {t.title}
                          {t.archive && ` · ${m.accounts_archived()}`}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {hasChildren && <FieldDescription>{m.category_parent_locked()}</FieldDescription>}
              </Field>
            )}
          </form.Field>

          <form.Field name="icon">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="category-icon">{m.category_icon()}</FieldLabel>
                <CategoryIconPicker
                  id="category-icon"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  color={categoryColor(preview, ledger.tagsById)}
                  className="w-fit"
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="color">
            {(field) => (
              <Field>
                <FieldLabel id="category-color-label">{m.category_color()}</FieldLabel>
                <CategoryColorPicker
                  aria-labelledby="category-color-label"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  auto={autoColor}
                />
              </Field>
            )}
          </form.Field>

          <FieldSet className="gap-3">
            <FieldLegend variant="label" className="mb-2">
              {m.category_offer()}
            </FieldLegend>
            {(["showOutcome", "showIncome"] as const).map((name) => (
              <form.Field key={name} name={name}>
                {(field) => (
                  <SwitchRow
                    name={name}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                )}
              </form.Field>
            ))}
          </FieldSet>

          <FieldSet className="gap-3">
            <FieldLegend variant="label" className="mb-2">
              {m.category_budget()}
            </FieldLegend>
            {(["budgetOutcome", "budgetIncome"] as const).map((name) => (
              <form.Field key={name} name={name}>
                {(field) => (
                  <SwitchRow
                    name={name}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                )}
              </form.Field>
            ))}
          </FieldSet>

          {/* rarer than a save and not undone by one, so out of the footer's reach */}
          {tag && (
            <>
              <FieldSeparator />
              <MergeCategory tag={tag} ledger={ledger} onDone={onClose} />
            </>
          )}
        </FieldGroup>
      </EditorSheetBody>
      <EditorSheetFooter>
        {tag && <DeleteCategory tag={tag} ledger={ledger} onDone={onClose} />}
        <Button type="submit" className="ml-auto" disabled={save.isPending}>
          {m.editor_save()}
          <ShortcutKeys keys={caps(shortcuts.save)} />
        </Button>
      </EditorSheetFooter>
    </form>
  );
}

/** How many live transactions a change rewrites, from the plan it saves. */
function useAffected(count: (referrers: Referrers) => number): number {
  const transactions = useTransactions().data ?? [];
  return count({ transaction: transactions, reminder: [], reminderMarker: [] });
}

function DeleteCategory({ tag, ledger, onDone }: { tag: Tag; ledger: Ledger; onDone: () => void }) {
  const remove = useDeleteTag();
  const count = useAffected(
    (referrers) => planTagDeletion(tag, ledger.tags, referrers).transaction?.length ?? 0,
  );
  const children = childrenOf(tag, ledger.tags);
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button type="button" variant="destructive" />}>
        <IoTrash data-icon="inline-start" />
        {m.editor_delete()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.confirm_delete_title({ name: tag.title })}</AlertDialogTitle>
          <AlertDialogDescription>
            {m.category_delete_description({ count })}
            {children.length > 0 &&
              ` ${m.category_delete_children({ names: children.map((c) => c.title).join(", ") })}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onDone();
              remove.mutate(tag, {
                onError: () =>
                  toast.add({
                    title: m.editor_delete_failed(),
                    description: m.editor_undone(),
                    type: "error",
                  }),
              });
            }}
          >
            {m.editor_delete()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function MergeCategory({ tag, ledger, onDone }: { tag: Tag; ledger: Ledger; onDone: () => void }) {
  const merge = useMergeTag();
  const [targetId, setTargetId] = useState("");
  const count = useAffected(
    (referrers) => referrers.transaction.filter((t) => t.tag?.includes(tag.id)).length,
  );
  const offered = useCallback(
    (t: Tag) => !t.archive && canMergeInto(tag, t, ledger.tags),
    [tag, ledger.tags],
  );
  const target = ledger.tagsById.get(targetId);
  const hasChildren = childrenOf(tag, ledger.tags).length > 0;
  if (!ledger.tags.some(offered)) {
    return null;
  }

  return (
    <AlertDialog onOpenChange={(open) => !open && setTargetId("")}>
      <AlertDialogTrigger render={<Button type="button" variant="outline" className="w-fit" />}>
        <IoGitMerge data-icon="inline-start" />
        {m.merge_into()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.category_merge_title({ name: tag.title })}</AlertDialogTitle>
          <AlertDialogDescription>
            {m.category_merge_description({ count, name: tag.title })}
            {hasChildren && ` ${m.category_merge_children()}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor="category-merge-target">{m.merge_target()}</FieldLabel>
          <CategoryCombobox
            id="category-merge-target"
            ledger={ledger}
            offered={offered}
            value={targetId}
            onValueChange={setTargetId}
            placeholder={m.category_merge_placeholder()}
          />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            disabled={!target}
            onClick={() => {
              if (!target) {
                return;
              }
              onDone();
              merge.mutate(
                { source: tag, target },
                {
                  onError: () =>
                    toast.add({
                      title: m.merge_failed(),
                      description: m.editor_undone(),
                      type: "error",
                    }),
                },
              );
            }}
          >
            {m.merge_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
