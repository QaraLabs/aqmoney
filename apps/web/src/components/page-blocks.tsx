import { Fragment } from "react";

import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { blockLabels, saveBlocks, useBlockParts, useBlocks } from "#/components/layout-parts.ts";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "#/components/ui/empty.tsx";
import { resetPageBlocks } from "@aqmoney/core/lib/device-preferences.ts";
import type { BlockId, BlockPage } from "@aqmoney/core/lib/layout.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** What a page shows, under the menu that arranges it (`LayoutMenu`). */
export function BlocksMenu<P extends BlockPage>({
  page,
  children,
}: {
  page: P;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useOverlay("arrange");
  const layout = useBlockParts(page);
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
 * The page's blocks in the reader's order, one under another; one with nothing to show is absent.
 * The two of a pair share a row in halves where there is room, while they are neighbours.
 */
export function PageBlocks<P extends BlockPage>({
  page,
  blocks,
  pairs = [],
}: {
  page: P;
  blocks: Partial<Record<BlockId<P>, React.ReactNode>>;
  pairs?: ReadonlyArray<readonly [BlockId<P>, BlockId<P>]>;
}) {
  const { visible } = useBlocks(page);
  const shown = visible.filter((id) => Boolean(blocks[id]));
  return shown.map((id, i) => {
    const paired = (other: BlockId<P> | undefined) =>
      other !== undefined && pairs.some((pair) => pair.includes(id) && pair.includes(other));
    if (paired(shown[i - 1])) {
      return null;
    }
    const next = shown[i + 1];
    if (next === undefined || !paired(next)) {
      return <Fragment key={id}>{blocks[id]}</Fragment>;
    }
    return (
      <div key={id} className="@container/pair">
        <div className="grid gap-x-12 gap-y-10 *:min-w-0 max-sm:gap-y-8 @3xl/pair:grid-cols-2">
          {blocks[id]}
          {blocks[next]}
        </div>
      </div>
    );
  });
}
