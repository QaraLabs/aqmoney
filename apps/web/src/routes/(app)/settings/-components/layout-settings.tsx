import { IoChevronDown } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { useId, useState } from "react";

import { useBlockParts, usePanelParts, useSidebarParts } from "#/components/layout-parts.ts";
import type { LayoutParts } from "#/components/layout-parts.ts";
import { ArrangeBlocks } from "#/components/page-blocks.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useScreens } from "#/hooks/use-screens.ts";
import {
  includeCreditPayments,
  panelEverywhere,
  transactionsView,
} from "@aqmoney/core/lib/device-preferences.ts";
import { PAGE_BLOCKS } from "@aqmoney/core/lib/layout.ts";
import type { BlockPage } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { MenuOrderField } from "./menu-order-field.tsx";

const hasBlocks = (screen: string): screen is BlockPage => Object.hasOwn(PAGE_BLOCKS, screen);

const VIEWS = ["standard", "advanced"] as const;

export function LayoutSettings() {
  const wide = useMediaQuery("(min-width: 1280px)");
  // where the shell has room for the accounts beside a page
  const besideAccounts = useMediaQuery("(min-width: 1024px)");
  const phone = usePhone();
  const screens = useScreens();
  const creditPayments = useSelector(includeCreditPayments.atom);
  const everywhere = useSelector(panelEverywhere.atom);
  const sidebar = useSidebarParts(!besideAccounts);
  const panel = usePanelParts();
  const view = useSelector(transactionsView.atom);
  const viewId = useId();
  const viewDescriptionId = useId();
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{m.settings_layout_navigation()}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-3">
            {!phone && (
              <>
                <MenuOrderField />
                <PartsField label={m.settings_layout_sidebar()} layout={sidebar} />
              </>
            )}
            <PartsField label={m.accounts_title()} layout={panel} />
            {besideAccounts && (
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor="panel-everywhere">
                    {m.layout_accounts_everywhere()}
                  </FieldLabel>
                  <FieldDescription>{m.layout_accounts_everywhere_description()}</FieldDescription>
                </FieldContent>
                <Switch
                  id="panel-everywhere"
                  checked={everywhere}
                  onCheckedChange={panelEverywhere.set}
                />
              </Field>
            )}
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            {wide ? m.settings_layout_reports_transactions() : m.settings_layout_reports()}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="include-credit-payments">
                  {m.overview_include_credit_payments()}
                </FieldLabel>
                <FieldDescription id="credit-payments-description">
                  {m.settings_layout_repayments_description()}
                </FieldDescription>
              </FieldContent>
              <Switch
                id="include-credit-payments"
                aria-describedby="credit-payments-description"
                checked={creditPayments}
                onCheckedChange={includeCreditPayments.set}
              />
            </Field>
            {wide && (
              <Field orientation="horizontal" className="flex-wrap justify-between">
                <FieldContent>
                  <FieldTitle id={viewId}>{m.settings_transactions_view()}</FieldTitle>
                  <FieldDescription id={viewDescriptionId}>
                    {m.settings_transactions_view_description()}
                  </FieldDescription>
                </FieldContent>
                <SegmentedControl
                  aria-labelledby={viewId}
                  aria-describedby={viewDescriptionId}
                  value={view}
                  values={VIEWS}
                  onValueChange={transactionsView.set}
                >
                  <ToggleGroupItem value="standard">
                    {m.settings_transactions_view_standard()}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="advanced">
                    {m.settings_transactions_view_advanced()}
                  </ToggleGroupItem>
                </SegmentedControl>
              </Field>
            )}
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{m.settings_layout_shown()}</CardTitle>
          <CardDescription>{m.settings_layout_shown_description()}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-3">
            {screens.map(({ id, label }) =>
              // a phone has Accounts in the place of the Overview
              !hasBlocks(id) || (phone && id === "overview") ? null : (
                <PageField key={id} page={id} label={label} />
              ),
            )}
          </FieldGroup>
        </CardContent>
      </Card>
    </>
  );
}

function PageField({ page, label }: { page: BlockPage; label: string }) {
  const [arranging, setArranging] = useState(false);
  return (
    <>
      <PartsField label={label} layout={useBlockParts(page)} onArrange={() => setArranging(true)} />
      <ArrangeBlocks page={page} open={arranging} onOpenChange={setArranging} />
    </>
  );
}

/** The parts of one area under a button that says how many are off. */
function PartsField({
  label,
  layout: { parts, changed, reset },
  onArrange,
}: {
  label: string;
  layout: LayoutParts;
  onArrange?: () => void;
}) {
  const id = useId();
  const hidden = parts.filter((part) => !part.shown).length;
  return (
    <Field orientation="horizontal" className="justify-between">
      <FieldTitle id={id}>{label}</FieldTitle>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              id={`${id}-shown`}
              variant="quiet"
              className="-mr-3.5"
              aria-labelledby={`${id} ${id}-shown`}
            />
          }
        >
          {!changed
            ? m.settings_layout_default()
            : hidden > 0
              ? m.settings_layout_hidden({ count: hidden })
              : m.settings_layout_all()}
          <IoChevronDown data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuGroup>
            {parts.map((part) => (
              <DropdownMenuCheckboxItem
                key={part.id}
                checked={part.shown}
                closeOnClick={false}
                onCheckedChange={part.show}
              >
                {part.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {onArrange && (
            <DropdownMenuItem onClick={onArrange}>{m.layout_change_order()}</DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={!changed} onClick={reset}>
            {m.layout_reset()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Field>
  );
}
