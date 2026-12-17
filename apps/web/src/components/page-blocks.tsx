import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { Fragment } from "react";

import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { PageHeaderActions } from "#/components/page.tsx";
import { Button } from "#/components/ui/button.tsx";
import { pageBlocks, resetPageBlocks } from "#/lib/device-preferences.ts";
import { arrange, PAGE_BLOCKS, type BlockId, type BlockPage } from "#/lib/layout.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "#/shared/i18n/messages.js";

/** A page's blocks as the reader arranged them. `custom` is false until they change something. */
export function useBlocks<P extends BlockPage>(page: P) {
  const saved = useSelector(pageBlocks.atom, (all) => all[page]);
  const all: readonly BlockId<P>[] = PAGE_BLOCKS[page];
  const order = arrange(saved?.order ?? [], all);
  const hidden = all.filter((id) => saved?.hidden.includes(id));
  const visible = order.filter((id) => !hidden.includes(id));
  const custom = hidden.length > 0 || order.some((id, i) => id !== all[i]);
  return { order, hidden, visible, custom };
}

/** The header's button that opens the list of the page's blocks. */
export function CustomizeBlocks<P extends BlockPage>({
  page,
  labels,
  className,
}: {
  page: P;
  labels: Record<BlockId<P>, string>;
  className?: string;
}) {
  const [open, setOpen] = useOverlay("arrange");
  const { order, hidden } = useBlocks(page);
  const save = (next: { order: string[]; hidden: string[] }) =>
    pageBlocks.set({ ...pageBlocks.atom.get(), [page]: next });
  return (
    <PageHeaderActions className={className}>
      <Button
        variant="quiet"
        size="icon"
        aria-label={m.arrange_page()}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontalIcon />
      </Button>
      <ArrangeDialog
        open={open}
        onOpenChange={setOpen}
        title={m.arrange_page()}
        description={m.arrange_page_description()}
        items={order.map((id) => ({ id, label: labels[id], shown: !hidden.includes(id) }))}
        onOrderChange={(next) => save({ order: next, hidden })}
        onShownChange={(id, shown) =>
          save({ order, hidden: shown ? hidden.filter((h) => h !== id) : [...hidden, id] })
        }
        onReset={() => resetPageBlocks(page)}
      />
    </PageHeaderActions>
  );
}

/**
 * The page's blocks in the reader's order. Neighbours that both have a `beside` weight share a row
 * where there is room for two.
 */
export function PageBlocks<P extends BlockPage>({
  page,
  blocks,
  beside = {},
}: {
  page: P;
  blocks: Record<BlockId<P>, React.ReactNode>;
  beside?: Partial<Record<BlockId<P>, "wide" | "even">>;
}) {
  const { visible } = useBlocks(page);
  const rows: BlockId<P>[][] = [];
  for (const id of visible) {
    if (!blocks[id]) continue;
    const row = rows.at(-1);
    if (beside[id] && row?.length === 1 && row[0] && beside[row[0]]) row.push(id);
    else rows.push([id]);
  }
  return rows.map((row) => {
    const [first] = row;
    if (row.length === 1) return <Fragment key={first}>{first && blocks[first]}</Fragment>;
    return (
      <div key={first} className="@container">
        <div className="flex flex-col gap-3 max-sm:gap-2 @3xl:flex-row">
          {row.map((id) => (
            <div
              key={id}
              className={cn(
                "flex min-w-0 flex-col *:flex-1",
                beside[id] === "wide" ? "@3xl:flex-[1.5_1_0%]" : "@3xl:flex-1",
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
