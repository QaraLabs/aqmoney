import { IoSearch, IoStorefront, IoWarning } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { MerchantLogo } from "#/components/merchant-glyph.tsx";
import { Row, RowContent, RowTitle } from "#/components/row.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useFilterCounts } from "#/hooks/use-filter-counts.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMerchantUsage } from "@aqmoney/core/hooks/use-merchant-usage.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import type { FilterCounts } from "@aqmoney/core/lib/transaction-filters.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { SettingsSection } from "../../-components/settings-section.tsx";
import { UsageHeading, UsageLink } from "../../-components/usage-link.tsx";
import { payeeEntries } from "@aqmoney/core/settings/payees.ts";
import type { PayeeEntry } from "@aqmoney/core/settings/payees.ts";
import { PayeeEditor } from "./payee-editor.tsx";

const route = getRouteApi("/(app)/settings/payees/");

const ROW_HEIGHT = 60;

// Payees (DESIGN.md, Categories and payees): ZenMoney's payee records by name, searchable, each
// with its logo and how many transactions it has, each row opening its editor in a sheet. An
// account can hold thousands, so the list is virtualised; it scrolls with the page.
export function PayeesPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  const phone = usePhone();
  return (
    // a phone's header has no room for the field beside the title
    <SettingsSection id="payees" actions={!phone && <PayeeSearch />}>
      {phone && <PayeeSearch />}
      <Card>
        {state.status === "ready" ? (
          <PayeeList ledger={state.ledger} />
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
      {state.status === "ready" && <PayeeEditor ledger={state.ledger} />}
    </SettingsSection>
  );
}

function PayeeSearch() {
  const { q } = route.useSearch();
  const navigate = route.useNavigate();
  const caps = useShortcutCaps();
  const searchRef = useRef<HTMLInputElement>(null);
  const searchCaps = caps(shortcuts.search);

  useHotkey(shortcuts.search, () => searchRef.current?.focus());

  return (
    <search className="w-64 @max-2xl:w-full">
      <InputGroup className="w-full">
        <InputGroupAddon>
          <IoSearch />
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
            } else if (event.key === "Escape") {
              event.currentTarget.blur();
            }
          }}
        />
        {searchCaps && (
          <InputGroupAddon align="inline-end">
            <ShortcutKeys keys={searchCaps} />
          </InputGroupAddon>
        )}
      </InputGroup>
    </search>
  );
}

function PayeeList({ ledger }: { ledger: Ledger }) {
  const { q, open } = route.useSearch();
  const locale = useSelector(localeAtom);
  const counts = useFilterCounts(ledger);
  const { usage } = useMerchantUsage(ledger);
  const entries = useMemo(
    () => payeeEntries(ledger.merchants, usage, q ?? "", locale),
    [ledger.merchants, usage, q, locale],
  );

  if (entries.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IoStorefront />
          </EmptyMedia>
          <EmptyTitle>
            {q ? m.tx_empty_search_title({ query: q }) : m.payees_empty_title()}
          </EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
      <UsageHeading />
      <CardContent>
        <VirtualList entries={entries} open={open} counts={counts} />
      </CardContent>
    </>
  );
}

// One row at a time is in the tab order; the arrows inside the list move it and Enter opens it.
function VirtualList({
  entries,
  open,
  counts,
}: {
  entries: ReadonlyArray<PayeeEntry>;
  open: string | undefined;
  /** Undefined while the transactions load. */
  counts: FilterCounts | undefined;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // how far down the page the list starts
  const [top, setTop] = useState(0);
  useLayoutEffect(() => setTop(listRef.current?.offsetTop ?? 0), []);
  const ids = useMemo(() => entries.map((e) => e.merchant.id), [entries]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const current =
    (open && ids.includes(open) ? open : undefined) ??
    (cursor && ids.includes(cursor) ? cursor : ids[0]);

  // oxlint-disable-next-line react/incompatible-library -- its functions read the scroll position, so the compiler rightly skips this component
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => listRef.current?.closest('[data-slot="page"]') ?? null,
    scrollMargin: top,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => entries[index]?.merchant.id ?? index,
    overscan: 10,
  });

  const move = (step: 1 | -1) => {
    const at = current === undefined ? -1 : ids.indexOf(current);
    const index = Math.min(Math.max(at + step, 0), ids.length - 1);
    const next = ids[index];
    if (next === undefined) {
      return;
    }
    setCursor(next);
    virtualizer.scrollToIndex(index, { align: "auto" });
    // the row renders once it is scrolled into the window
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus(),
    );
  };
  useHotkey("ArrowDown", () => move(1), { target: listRef });
  useHotkey("ArrowUp", () => move(-1), { target: listRef });

  return (
    <div
      ref={listRef}
      className="relative list-bleed"
      style={{ height: virtualizer.getTotalSize() }}
      role="list"
      aria-label={m.payees_title()}
    >
      {virtualizer.getVirtualItems().map((virtual) => {
        const entry = entries[virtual.index];
        if (!entry) {
          return null;
        }
        const { merchant, domain } = entry;
        const tabIndex = current === merchant.id ? 0 : -1;
        return (
          <div
            key={virtual.key}
            className="absolute top-0 left-0 flex w-full items-center gap-1"
            style={{ transform: `translateY(${virtual.start - top}px)` }}
            role="listitem"
          >
            <Row
              className="flex-1"
              data-id={merchant.id}
              selected={open === merchant.id}
              aria-current={open === merchant.id ? "true" : undefined}
              render={
                <Link
                  to="/settings/payees"
                  search={(prev) => ({ ...prev, open: merchant.id })}
                  tabIndex={tabIndex}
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
              </RowContent>
            </Row>
            {counts && (
              <UsageLink
                name={merchant.title}
                count={counts.payee(merchant.title)}
                filter={{ key: "payees", values: [merchant.title] }}
                tabIndex={tabIndex}
                onFocus={() => setCursor(merchant.id)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy aria-label={m.status_loading()}>
      <RowsSkeleton count={7} amounts={false} />
    </div>
  );
}
