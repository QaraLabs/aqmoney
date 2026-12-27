import { MagnifyingGlassIcon, StorefrontIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { MerchantLogo } from "#/components/merchant-glyph.tsx";
import { Page, PageHeader, PageHeaderControls } from "#/components/page.tsx";
import { Row, RowContent, RowDescription, RowTitle } from "#/components/row.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { useMerchantUsage } from "#/hooks/use-merchant-usage.ts";
import { localeAtom } from "#/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { SubpageTitle } from "../../-components/subpage-title.tsx";
import { payeeEntries, type PayeeEntry } from "../-lib/payees.ts";
import { PayeeEditor } from "./payee-editor.tsx";

const route = getRouteApi("/(app)/settings/payees/");

const ROW_HEIGHT = 56;

// Payees (DESIGN.md, Categories and payees): ZenMoney's payee records by name, searchable, each
// with its logo and how many transactions use it, each row opening its editor in a sheet. An account can hold
// thousands, so the list is virtualised and scrolls inside its card, as Transactions does.
export function PayeesPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    <Page scroll={false} width="list">
      <Header />
      <Card className="min-h-0 flex-1">
        {state.status === "ready" ? (
          <PayeeList ledger={state.ledger} />
        ) : state.status === "error" ? (
          <Alert variant="destructive" className="m-3 w-auto">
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
      {state.status === "ready" && <PayeeEditor ledger={state.ledger} />}
    </Page>
  );
}

function Header() {
  const { q } = route.useSearch();
  const navigate = route.useNavigate();
  const caps = useShortcutCaps();
  const searchRef = useRef<HTMLInputElement>(null);
  const searchCaps = caps(shortcuts.search);

  useHotkey(shortcuts.search, () => searchRef.current?.focus());

  return (
    <PageHeader>
      <SubpageTitle>{m.payees_title()}</SubpageTitle>
      <PageHeaderControls className="sm:w-64">
        <search className="w-full">
          <InputGroup className="w-full">
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchRef}
              type="search"
              aria-label={m.payees_search_label()}
              placeholder={m.payees_search_placeholder()}
              value={q ?? ""}
              onChange={(event) =>
                void navigate({
                  search: (prev) => ({ ...prev, q: event.target.value || undefined }),
                  replace: true,
                })
              }
              onKeyDown={(event) => {
                // Escape in the search clears it first, then leaves it
                if (event.key === "Escape" && q) {
                  event.preventDefault();
                  void navigate({ search: (prev) => ({ ...prev, q: undefined }), replace: true });
                } else if (event.key === "Escape") event.currentTarget.blur();
              }}
            />
            {searchCaps && (
              <InputGroupAddon align="inline-end">
                <ShortcutKeys keys={searchCaps} />
              </InputGroupAddon>
            )}
          </InputGroup>
        </search>
      </PageHeaderControls>
    </PageHeader>
  );
}

function PayeeList({ ledger }: { ledger: Ledger }) {
  const { q, open } = route.useSearch();
  const locale = useSelector(localeAtom);
  const { usage, counted } = useMerchantUsage(ledger);
  const entries = useMemo(
    () => payeeEntries(ledger.merchants, usage, q ?? "", locale),
    [ledger.merchants, usage, q, locale],
  );

  if (entries.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <StorefrontIcon />
          </EmptyMedia>
          <EmptyTitle>
            {q ? m.tx_empty_search_title({ query: q }) : m.payees_empty_title()}
          </EmptyTitle>
          <EmptyDescription>
            {q ? m.payees_empty_search_description() : m.payees_empty_description()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <VirtualList entries={entries} open={open} counted={counted} />;
}

// One row at a time is in the tab order; the arrows inside the list move it and Enter opens it.
function VirtualList({
  entries,
  open,
  counted,
}: {
  entries: readonly PayeeEntry[];
  open: string | undefined;
  /** False while the transactions load: the counts are not known yet. */
  counted: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => entries.map((e) => e.merchant.id), [entries]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const current =
    (open && ids.includes(open) ? open : undefined) ??
    (cursor && ids.includes(cursor) ? cursor : ids[0]);

  // Back and Forward bring the list back to where that entry left it (router.tsx keeps it).
  const restored = useElementScrollRestoration({ id: "payee-list" });
  const virtualizer = useVirtualizer({
    count: entries.length,
    initialOffset: restored?.scrollY,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => entries[index]?.merchant.id ?? index,
    overscan: 10,
  });

  const move = (step: 1 | -1) => {
    const at = current === undefined ? -1 : ids.indexOf(current);
    const index = Math.min(Math.max(at + step, 0), ids.length - 1);
    const next = ids[index];
    if (next === undefined) return;
    setCursor(next);
    virtualizer.scrollToIndex(index, { align: "auto" });
    // the row renders once it is scrolled into the window
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus(),
    );
  };
  useHotkey("ArrowDown", () => move(1), { target: scrollRef });
  useHotkey("ArrowUp", () => move(-1), { target: scrollRef });

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="payee-list"
      className="page-bleed min-h-0 flex-1 overflow-y-auto pb-16"
      role="list"
      aria-label={m.payees_title()}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtual) => {
          const entry = entries[virtual.index];
          if (!entry) return null;
          const { merchant, count, domain } = entry;
          return (
            <div
              key={virtual.key}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtual.start}px)` }}
              role="listitem"
            >
              <Row
                data-id={merchant.id}
                selected={open === merchant.id}
                aria-current={open === merchant.id ? "true" : undefined}
                render={
                  <Link
                    to="/settings/payees"
                    search={(prev) => ({ ...prev, open: merchant.id })}
                    tabIndex={current === merchant.id ? 0 : -1}
                    onFocus={() => setCursor(merchant.id)}
                  />
                }
              >
                <IconChip>
                  <MerchantLogo domain={domain} className="size-6">
                    <span className="type-label">
                      {merchant.title.trim().charAt(0).toLocaleUpperCase()}
                    </span>
                  </MerchantLogo>
                </IconChip>
                <RowContent>
                  <RowTitle>{merchant.title}</RowTitle>
                  {counted && <RowDescription>{m.usage_transactions({ count })}</RowDescription>}
                </RowContent>
              </Row>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col p-3" aria-busy aria-label={m.status_loading()}>
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex h-row items-center gap-4 px-3">
          <Skeleton className="size-chip" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3.5 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
