import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { exclusionCount } from "#/lib/analytics-exclusions.ts";
import { categoryColor } from "#/lib/category.ts";
import { analyticsExclusions } from "#/lib/device-preferences.ts";
import { localeAtom } from "#/lib/locale.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

// Lets the user exclude specific accounts or top-level categories from analytics (Overview,
// Breakdown, Trends) without changing ZenMoney data — useful for transit or work expenses.
export function AnalyticsScopeButton({ ledger }: { ledger: Ledger }) {
  const [open, setOpen] = useState(false);
  const locale = useSelector(localeAtom);
  const exclusions = useSelector(analyticsExclusions.atom);
  const count = exclusionCount(exclusions);

  const openAccounts = useMemo(
    () =>
      ledger.accounts
        .filter((a) => !a.archive && a.type !== "debt")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [ledger.accounts, locale],
  );
  const topCategories = useMemo(
    () =>
      ledger.tags
        .filter((t) => !t.archive && t.parent === null)
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [ledger.tags, locale],
  );

  const toggleAccount = (id: string, included: boolean) => {
    const rest = exclusions.accounts.filter((other) => other !== id);
    analyticsExclusions.set({
      ...exclusions,
      accounts: included ? rest : [...rest, id],
    });
  };

  const toggleCategory = (id: string, included: boolean) => {
    const rest = exclusions.categories.filter((other) => other !== id);
    analyticsExclusions.set({
      ...exclusions,
      categories: included ? rest : [...rest, id],
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant={count > 0 ? "secondary" : "outline"}
            size="sm"
            aria-label={m.analytics_scope_title()}
          />
        }
      >
        <SlidersHorizontalIcon data-icon="inline-start" />
        <span className="max-sm:sr-only">{m.analytics_scope_button()}</span>
        {count > 0 && (
          <span className="ml-1 rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
            −{count}
          </span>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{m.analytics_scope_title()}</DialogTitle>
          <DialogDescription>{m.analytics_scope_description()}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <h3 className="type-label text-muted-foreground">{m.accounts_group_accounts()}</h3>
            <div className="flex flex-col gap-1">
              {openAccounts.map((acc) => {
                const included = !exclusions.accounts.includes(acc.id);
                return (
                  <label
                    key={acc.id}
                    className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent"
                  >
                    <Checkbox
                      checked={included}
                      onCheckedChange={(checked) => toggleAccount(acc.id, checked === true)}
                    />
                    <AccountGlyph
                      type={acc.type}
                      company={acc.company}
                      savings={accountGroup(acc) === "savings"}
                    />
                    <span className="min-w-0 flex-1 truncate">{acc.title}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="type-label text-muted-foreground">{m.categories_title()}</h3>
            <div className="flex flex-col gap-1">
              {topCategories.map((tag) => {
                const included = !exclusions.categories.includes(tag.id);
                return (
                  <label
                    key={tag.id}
                    className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent"
                  >
                    <Checkbox
                      checked={included}
                      onCheckedChange={(checked) => toggleCategory(tag.id, checked === true)}
                    />
                    <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
                      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
                    </IconChip>
                    <span className="min-w-0 flex-1 truncate">{tag.title}</span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        <DialogFooter>
          {count > 0 && (
            <Button
              type="button"
              variant="quiet"
              onClick={() => analyticsExclusions.set({ accounts: [], categories: [] })}
            >
              {m.analytics_scope_reset()}
            </Button>
          )}
          <Button type="button" onClick={() => setOpen(false)}>
            {m.editor_category_done()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
