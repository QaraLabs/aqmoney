import { cn } from "cn";
import { Fragment } from "react";

import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { blockLabels, saveBlocks, useBlockParts, useBlocks } from "#/components/layout-parts.ts";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "#/components/ui/empty.tsx";
import { resetPageBlocks } from "#/lib/device-preferences.ts";
import type { BlockId, BlockPage } from "#/lib/layout.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "#/shared/i18n/messages.js";

/** What a page shows, under the menu that arranges it (`LayoutMenu`). */
export function BlocksMenu<P extends BlockPage>({
  page,
  only,
  children,
}: {
  page: P;
  /** The blocks on the open tab of a page that has tabs. */
  only?: readonly BlockId<P>[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useOverlay("arrange");
  const layout = useBlockParts(page, only);
  return (
    <>
      <LayoutMenu
        title={m.layout_page()}
        layout={layout}
        onArrange={() => setOpen(true)}
        className="flex shrink-0 grow flex-col gap-10 *:shrink-0 max-sm:gap-8"
      >
        {layout.parts.some((part) => part.shown) ? (
          children
        ) : (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyTitle>{m.layout_empty()}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="secondary" onClick={layout.reset}>
                {m.layout_reset()}
              </Button>
            </EmptyContent>
          </Empty>
        )}
      </LayoutMenu>
      <ArrangeBlocks page={page} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The window that orders a page's blocks and turns them on and off. */
export function ArrangeBlocks<P extends BlockPage>({
  page,
  open,
  onOpenChange,
}: {
  page: P;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { order, hidden } = useBlocks(page);
  const labels = blockLabels[page]();
  return (
    <ArrangeDialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.arrange_page()}
      description={m.arrange_page_description()}
      items={order.map((id) => ({
        id,
        label: labels[id],
        // Overview's figures turn off one by one, in the menu
        shown: id === "figures" ? undefined : !hidden.includes(id),
      }))}
      onOrderChange={(next) => saveBlocks(page, { order: next, hidden })}
      onShownChange={(id, shown) =>
        saveBlocks(page, {
          order,
          hidden: shown ? hidden.filter((h) => h !== id) : [...hidden, id],
        })
      }
      onReset={() => resetPageBlocks(page)}
    />
  );
}

/**
 * The page's blocks in the reader's order, on a grid of thirds. Neighbours whose `beside` spans fill
 * the three columns share a row where there is room, so one pair stands on the columns of the next.
 */
export function PageBlocks<P extends BlockPage>({
  page,
  blocks,
  beside = {},
}: {
  page: P;
  blocks: Record<BlockId<P>, React.ReactNode>;
  beside?: Partial<Record<BlockId<P>, 1 | 2>>;
}) {
  const { visible } = useBlocks(page);
  const rows: BlockId<P>[][] = [];
  for (const id of visible) {
    if (!blocks[id]) continue;
    const row = rows.at(-1);
    const previous = row?.length === 1 && row[0] ? beside[row[0]] : undefined;
    if (row && previous && previous + (beside[id] ?? 0) === 3) row.push(id);
    else rows.push([id]);
  }
  return rows.map((row) => {
    const [first] = row;
    if (row.length === 1) return <Fragment key={first}>{first && blocks[first]}</Fragment>;
    return (
      <div key={first} className="@container">
        <div className="grid gap-x-12 gap-y-10 @[56rem]:grid-cols-3">
          {row.map((id) => (
            <div
              key={id}
              className={cn(
                "flex min-w-0 flex-col *:flex-1",
                beside[id] === 2 && "@[56rem]:col-span-2",
              )}
            >
              {blocks[id]}
            </div>
          ))}
        </div>
      </div>
    );
  });
}
