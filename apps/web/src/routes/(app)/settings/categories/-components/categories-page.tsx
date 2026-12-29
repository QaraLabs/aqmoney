import { IoAdd, IoPricetag, IoWarning } from "react-icons/io5";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Row, RowContent, RowDescription, RowTitle } from "#/components/row.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { localeAtom } from "#/lib/locale.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { SettingsSection } from "../../-components/settings-section.tsx";
import { categoryTree, tagUsage } from "../-lib/tree.ts";
import { CategoryEditor } from "./category-editor.tsx";

const route = getRouteApi("/(app)/settings/categories/");

// Categories (DESIGN.md, Categories and payees): every ZenMoney category as a tree one level deep,
// each row opening its editor in a sheet. The open one is the `open` search param.
export function CategoriesPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    <SettingsSection
      id="categories"
      actions={
        <Button
          render={<Link to="/settings/categories" search={(prev) => ({ ...prev, open: "new" })} />}
          nativeButton={false}
        >
          <IoAdd data-icon="inline-start" />
          {m.categories_new_short()}
        </Button>
      }
    >
      <Card>
        {state.status === "ready" ? (
          <CategoryList ledger={state.ledger} />
        ) : state.status === "error" ? (
          <Alert variant="destructive">
            <IoWarning />
            <AlertTitle>{m.region_error_title()}</AlertTitle>
            <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
            <AlertAction>
              <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
                {m.sync_retry()}
              </Button>
            </AlertAction>
          </Alert>
        ) : (
          <ListSkeleton />
        )}
      </Card>
      {state.status === "ready" && <CategoryEditor ledger={state.ledger} />}
    </SettingsSection>
  );
}

function CategoryList({ ledger }: { ledger: Ledger }) {
  const { open } = route.useSearch();
  const locale = useSelector(localeAtom);
  const transactions = useTransactions().data;
  const [showArchived, setShowArchived] = useState(false);
  const tree = useMemo(
    () =>
      categoryTree(
        ledger.tags.filter((tag) => showArchived || !tag.archive),
        locale,
      ),
    [ledger.tags, locale, showArchived],
  );
  const usage = useMemo(() => tagUsage(transactions ?? []), [transactions]);

  if (ledger.tags.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IoPricetag />
          </EmptyMedia>
          <EmptyTitle>{m.categories_empty_title()}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button
            render={
              <Link to="/settings/categories" search={(prev) => ({ ...prev, open: "new" })} />
            }
            nativeButton={false}
          >
            <IoAdd data-icon="inline-start" />
            {m.categories_new()}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const row = (tag: Tag) => (
    <CategoryRow
      tag={tag}
      ledger={ledger}
      count={transactions ? (usage.get(tag.id) ?? 0) : undefined}
      selected={open === tag.id}
    />
  );
  return (
    <>
      <ul aria-label={m.categories_title()} className="list-bleed flex flex-col">
        {tree.map((node) => (
          <li key={node.tag.id}>
            {row(node.tag)}
            {node.children.length > 0 && (
              // subcategories one step in, under their parent's chip
              <ul className="flex flex-col pl-8 max-sm:pl-6">
                {node.children.map((child) => (
                  <li key={child.id}>{row(child)}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {ledger.tags.some((tag) => tag.archive) && (
        <div className="py-2">
          <ArchivedToggle open={showArchived} onChange={setShowArchived} />
        </div>
      )}
    </>
  );
}

/** A category: its chip, its name, and where it is offered, how often it is used, if archived. */
function CategoryRow({
  tag,
  ledger,
  count,
  selected,
}: {
  tag: Tag;
  ledger: Ledger;
  /** Undefined while the transactions load. */
  count: number | undefined;
  selected: boolean;
}) {
  const offered = [
    tag.showOutcome && m.categories_offered_expense(),
    tag.showIncome && m.categories_offered_income(),
  ].filter(Boolean);
  const detail = [
    offered.length > 0 ? offered.join(", ") : m.categories_offered_none(),
    count !== undefined && m.usage_transactions({ count }),
    tag.archive && m.accounts_archived(),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Row
      selected={selected}
      dimmed={tag.archive}
      aria-current={selected ? "true" : undefined}
      render={<Link to="/settings/categories" search={(prev) => ({ ...prev, open: tag.id })} />}
    >
      <IconChip color={categoryColor(tag, ledger.tagsById)}>
        <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
      </IconChip>
      <RowContent>
        <RowTitle>{tag.title}</RowTitle>
        <RowDescription>{detail}</RowDescription>
      </RowContent>
    </Row>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy aria-label={m.status_loading()}>
      <RowsSkeleton count={7} described amounts={false} />
    </div>
  );
}
