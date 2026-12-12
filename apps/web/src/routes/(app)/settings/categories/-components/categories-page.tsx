import { PlusIcon, TagIcon, WarningIcon } from "@phosphor-icons/react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Page, PageHeader, PageHeaderActions } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle } from "#/components/row.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { localeAtom } from "#/lib/locale.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { SubpageTitle } from "../../-components/subpage-title.tsx";
import { categoryTree, tagUsage } from "../-lib/tree.ts";
import { CategoryEditor } from "./category-editor.tsx";

const route = getRouteApi("/(app)/settings/categories/");

// Categories (DESIGN.md, Categories and payees): every ZenMoney category as a tree one level deep,
// each row opening its editor in a sheet. The open one is the `open` search param.
export function CategoriesPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    <Page>
      <PageHeader className="max-w-2xl">
        <SubpageTitle>{m.categories_title()}</SubpageTitle>
        <PageHeaderActions>
          <Button
            render={
              <Link to="/settings/categories" search={(prev) => ({ ...prev, open: "new" })} />
            }
            nativeButton={false}
          >
            <PlusIcon data-icon="inline-start" />
            {m.categories_new_short()}
          </Button>
        </PageHeaderActions>
      </PageHeader>
      <Card className="w-full max-w-2xl px-3 py-3">
        {state.status === "ready" ? (
          <CategoryList ledger={state.ledger} />
        ) : state.status === "error" ? (
          <Alert variant="destructive" className="mx-3 w-auto">
            <WarningIcon />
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
    </Page>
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
            <TagIcon />
          </EmptyMedia>
          <EmptyTitle>{m.categories_empty_title()}</EmptyTitle>
          <EmptyDescription>{m.categories_empty_description()}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            render={
              <Link to="/settings/categories" search={(prev) => ({ ...prev, open: "new" })} />
            }
            nativeButton={false}
          >
            <PlusIcon data-icon="inline-start" />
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
      <ul aria-label={m.categories_title()} className="flex flex-col">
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
        <ArchivedToggle open={showArchived} onChange={setShowArchived} />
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
    <div className="flex flex-col" aria-busy aria-label={m.status_loading()}>
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex h-row items-center gap-4 px-3">
          <Skeleton className="size-chip rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3.5 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
