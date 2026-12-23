import {
  ArrowsClockwiseIcon,
  ArrowsLeftRightIcon,
  BasketIcon,
  CaretDownIcon,
  ChartDonutIcon,
  ChatTextIcon,
  CommandIcon,
  GearSixIcon,
  HouseIcon,
  MagnifyingGlassIcon,
  PiggyBankIcon,
  PlusIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WalletIcon,
} from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useRef, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { AccountGlyph } from "#/components/account-glyph.tsx";
import { MerchantGlyph, MerchantLogo } from "#/components/merchant-glyph.tsx";
import { CategoryColorPicker, CategoryIconPicker } from "#/components/category-pickers.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
import {
  EditorSheet,
  EditorSheetBody,
  EditorSheetFooter,
  EditorSheetHeader,
} from "#/components/editor-sheet.tsx";
import {
  NotInBalanceMark,
  PanelToggle,
  Strip,
  StripCardLine,
  StripDivider,
  StripItem,
} from "#/components/blocks/accounts-panel/index.ts";
import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { RailItem } from "#/components/blocks/app-rail/index.ts";
import {
  FilterChip,
  FilterChipKey,
  FilterChipLabel,
  FilterChipRemove,
  FilterChipTrigger,
} from "#/components/filter-chip.tsx";
import { IconChip, IconChipMask } from "#/components/icon-chip.tsx";
import { Logo } from "#/components/logo.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { AmountInput } from "#/components/money/amount-input.tsx";
import { Keypad, typeKey } from "#/components/money/keypad.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { comparisons, type CompareBase } from "#/lib/compare.ts";
import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { WrappedLink } from "#/components/wrapped-link.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  Stat,
  StatAction,
  StatCard,
  StatCards,
  StatDetail,
  StatGroup,
  StatLabel,
  StatValue,
} from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "#/components/ui/input-group.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { tagColor } from "#/lib/category.ts";
import { categoryIconAsset } from "#/lib/category-icon.ts";
import { currencyFormat } from "#/lib/device-preferences.ts";
import { localeAtom } from "#/lib/locale.ts";
import {
  amountInputText,
  CURRENCY_FORMATS,
  evaluateAmount,
  formatMoney,
  money,
} from "#/lib/money.ts";
import { currentMonth, isoDate, type Month } from "#/lib/month.ts";
import { resolvePeriod, type Period } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { screenShortcuts, shortcuts } from "#/lib/shortcuts.ts";

import { KZT, USDT, accounts, categories, currencyOf, transactions } from "./fixtures.ts";
import { Charts } from "./charts.tsx";
import { Example, previewState, Section, StateMatrix } from "./showcase.tsx";

const tones = ["plain", "income", "negative", "savings", "transfer", "muted"] as const;
const sizes = ["label", "body", "title", "headline", "display"] as const;
const periods = ["1m", "3m", "ytd", "1y", "all"] as const;
// Logos with their own ground and without one (dark marks on nothing), to check the backing.
const logoSamples = [4624, 4902, 15395, 12574, 15371, 15380, 15538, 15620, 15654, 15693];
const iconSamples = ["1008_lunch", "3004_taxi", "5401_exterior", "6502_pill", "9013_portfolio"];

function Amounts() {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const example = money(-123456.78, KZT);
  return (
    <Section
      id="amounts"
      title="Amounts"
      description="Formatted by lib/money.ts only: tabular numerals, minor units only when not zero and in the same ink, a + for income and a U+2212 minus for a negative balance. Amounts never animate."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Example title="Tones" caption="Colour only where money changes meaning.">
          <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-3">
            {tones.map((tone) => {
              const value =
                tone === "negative"
                  ? money(-7200, KZT)
                  : money(tone === "plain" ? 31240 : 160000, KZT);
              return (
                <div key={tone} className="flex flex-col gap-1">
                  <span className="font-mono type-label font-normal text-muted-foreground">
                    {tone}
                  </span>
                  <Amount value={value} currency={currencyOf(value)} tone={tone} />
                </div>
              );
            })}
          </div>
        </Example>
        <Example title="Sizes and edge cases" caption="A code that is not ISO; hidden savings.">
          <div className="flex w-full flex-col gap-2">
            {sizes.map((size) => (
              <Amount
                key={size}
                value={money(8519200, KZT)}
                currency={{ shortTitle: "KZT" }}
                size={size}
              />
            ))}
            <Amount value={money(61.4, USDT)} currency={{ shortTitle: "USDT" }} />
            <Amount
              value={money(3940000, KZT)}
              currency={{ shortTitle: "KZT" }}
              tone="savings"
              hidden
            />
          </div>
        </Example>
        <Example
          title="Currency formats"
          caption="The Settings choice, applied to every amount. The one in use is marked."
          className="lg:col-span-2"
        >
          <div className="grid w-full gap-x-8 gap-y-2 sm:grid-cols-2">
            {CURRENCY_FORMATS.map((option) => (
              <div key={option} className="flex items-baseline justify-between gap-4">
                <span className="font-mono type-label font-normal text-muted-foreground">
                  {option}
                  {option === format && " · in use"}
                </span>
                <span className="tabular-nums">
                  {formatMoney(example, { shortTitle: "KZT" }, locale, { format: option })}
                </span>
              </div>
            ))}
          </div>
        </Example>
        <Example title="Delta pill">
          <DeltaPill tone="income">+6.7%</DeltaPill>
          <DeltaPill tone="negative">+12%</DeltaPill>
          <DeltaPill tone="savings">+1 365 040 ₸ · 19.1%</DeltaPill>
          <DeltaPill>0%</DeltaPill>
        </Example>
        <Example
          title="Icon chips"
          caption="40px, or 32px in compact rows; filled icons on a 16% tint."
        >
          <IconChip color={categories[0].color}>
            <HouseIcon />
          </IconChip>
          <IconChip color={categories[1].color}>
            <BasketIcon />
          </IconChip>
          <IconChip tone="transfer">
            <ArrowsLeftRightIcon />
          </IconChip>
          <IconChip tone="transfer">
            <PiggyBankIcon />
          </IconChip>
          <IconChip tone="savings">
            <ArrowsLeftRightIcon />
          </IconChip>
          <IconChip tone="income">
            <WalletIcon />
          </IconChip>
          <IconChip color={categories[4].color}>
            <span className="type-label">T</span>
          </IconChip>
        </Example>
        <Example
          title="Bank logos and ZenMoney icons"
          caption="An account's logo is drawn bare at its own shape, 28px in a 32px slot; cash, an unknown bank and a logo that fails show the type's glyph bare in muted ink, savings in gold. Category icons are ZenMoney's one-colour files drawn in the chip's colour, at 40 and 32px."
        >
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {logoSamples.map((company) => (
                <AccountGlyph key={company} type="ccard" company={company} />
              ))}
              <AccountGlyph type="cash" company={logoSamples[0]} />
              <AccountGlyph type="ccard" company={1} />
              <AccountGlyph type="deposit" savings />
              <AccountGlyph type="deposit" icon={15492} savings />
              <AccountGlyph type="deposit" icon="star" savings />
              <AccountGlyph type="debt" />
            </div>
            {(["default", "sm"] as const).map((size) => (
              <div key={size} className="flex flex-wrap items-center gap-2">
                {iconSamples.map((icon, i) => {
                  const src = categoryIconAsset(icon);
                  return (
                    src && (
                      <IconChip
                        key={icon}
                        size={size}
                        color={categories[i % categories.length]?.color}
                      >
                        <IconChipMask src={src} />
                      </IconChip>
                    )
                  );
                })}
              </div>
            ))}
          </div>
        </Example>
        <Example
          title="Payee logos"
          caption="A payee's logo is its website's icon, 24px in a 32px slot in a picker; a payee with no website named, or one with no icon, shows a shop, or a person for someone owed. On the Payees list the logo sits in the chip, over the initial it replaces."
        >
          <div className="flex flex-wrap items-center gap-2">
            <MerchantGlyph domain="wolt.com" />
            <MerchantGlyph domain="technodom.kz" />
            <MerchantGlyph domain={null} />
            <MerchantGlyph domain={null} person />
            <IconChip>
              <MerchantLogo domain="kaspi.kz" className="size-6">
                <span className="type-label">K</span>
              </MerchantLogo>
            </IconChip>
            <IconChip>
              <MerchantLogo domain={null} className="size-6">
                <span className="type-label">L</span>
              </MerchantLogo>
            </IconChip>
          </div>
        </Example>
        <Example
          title="Stat cards"
          caption="A screen's headline figures take a card each, and each card opens what its figure is made of: another screen, or its arithmetic in a popover."
          stage="page"
          className="lg:col-span-2"
        >
          <StatCards className="w-full">
            <StatCard>
              <StatLabel>Expenses</StatLabel>
              <StatValue>
                <Amount
                  value={money(356238, KZT)}
                  currency={currencyOf(money(0, KZT))}
                  size="headline"
                />
              </StatValue>
              <StatAction opens="page" aria-label="Expenses by category" />
            </StatCard>
            <StatCard>
              <StatLabel>Projected balance</StatLabel>
              <StatValue>
                <Amount
                  value={money(952452, KZT)}
                  currency={currencyOf(money(0, KZT))}
                  size="headline"
                />
              </StatValue>
              <Popover>
                <PopoverTrigger
                  render={<StatAction opens="detail" aria-label="How it adds up" />}
                />
                <PopoverContent align="end">
                  <PopoverTitle>How it adds up</PopoverTitle>
                </PopoverContent>
              </Popover>
            </StatCard>
          </StatCards>
        </Example>
      </div>
    </Section>
  );
}

function Rows() {
  const [showArchived, setShowArchived] = useState(false);
  return (
    <Section
      id="rows"
      title="Rows"
      description="56px rows with a 40px chip; 48px compact rows with a 32px chip in the accounts panel. Hover is the wash, selection the selected fill, both full width with 12px corners."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Example title="Transactions" stage="page">
          <Card className="w-full gap-2 px-3 py-3">
            {transactions.map((t, index) => (
              <Row key={t.id} selected={index === 2} render={<button type="button" />}>
                {t.category ? (
                  <IconChip color={t.category.color}>
                    {index === 0 ? <HouseIcon /> : <BasketIcon />}
                  </IconChip>
                ) : (
                  <IconChip tone={t.tone === "income" ? "income" : "transfer"}>
                    {t.tone === "income" ? <WalletIcon /> : <ArrowsLeftRightIcon />}
                  </IconChip>
                )}
                <RowContent>
                  <RowTitle>{t.title}</RowTitle>
                  <RowDescription>{t.detail}</RowDescription>
                </RowContent>
                <RowTrailing>
                  <Amount value={t.amount} currency={currencyOf(t.amount)} tone={t.tone} />
                </RowTrailing>
              </Row>
            ))}
          </Card>
        </Example>
        <Example title="Accounts, compact" stage="page">
          <Card className="w-full gap-1 px-2 py-3">
            {accounts.map((a, index) => (
              <Row
                key={a.value}
                density="compact"
                selected={index === 0}
                render={<button type="button" />}
              >
                <AccountGlyph
                  type={a.value === "cash" ? "cash" : "ccard"}
                  savings={a.value === "deposit"}
                />
                <RowContent>
                  <RowTitle>{a.label}</RowTitle>
                </RowContent>
                <RowTrailing>
                  <Amount value={a.balance} currency={currencyOf(a.balance)} />
                </RowTrailing>
              </Row>
            ))}
            {/* an open account kept out of Balance, counted in its group's total: a quiet mark after the name */}
            <Row density="compact" render={<button type="button" />}>
              <AccountGlyph type="ccard" />
              <RowContent>
                <div className="flex min-w-0 items-center gap-1.5">
                  <RowTitle>Business card</RowTitle>
                  <NotInBalanceMark />
                </div>
              </RowContent>
              <RowTrailing>
                <Amount value={money(420000, KZT)} currency={currencyOf(money(420000, KZT))} />
              </RowTrailing>
            </Row>
            {showArchived && (
              <Row density="compact" dimmed render={<button type="button" />}>
                <AccountGlyph type="ccard" />
                <RowContent>
                  <RowTitle>Old card</RowTitle>
                  <RowDescription>Archived</RowDescription>
                </RowContent>
                <RowTrailing>
                  <Amount value={money(0, KZT)} currency={currencyOf(money(0, KZT))} />
                </RowTrailing>
              </Row>
            )}
            <div className="self-start">
              <ArchivedToggle open={showArchived} onChange={setShowArchived} />
            </div>
          </Card>
        </Example>
        <Example
          title="Accounts, collapsed"
          caption="The panel collapsed to the 64px strip: a chip per account, groups apart by a short rule, the selected one on its square. Hover or focus a chip for its card: the name and balance, and the converted amount for another currency."
          stage="page"
        >
          <div className="flex h-[26rem]">
            <div className="w-strip shrink-0 rounded-2xl bg-surface">
              <Strip>
                <PanelToggle expanded={false} onToggle={() => {}} side="right" />
                <StripDivider />
                {accounts.slice(0, 4).map((a, index) => (
                  <StripItem
                    key={a.value}
                    label={a.label}
                    selected={index === 0}
                    render={<Button variant="quiet" size="icon-lg" />}
                    chip={<AccountGlyph type={a.value === "cash" ? "cash" : "ccard"} />}
                  >
                    <StripCardLine title={a.label}>
                      <Amount value={a.balance} currency={currencyOf(a.balance)} />
                    </StripCardLine>
                  </StripItem>
                ))}
                <StripDivider />
                <StripItem
                  label="Term deposit"
                  render={<Button variant="quiet" size="icon-lg" />}
                  chip={<AccountGlyph type="deposit" savings />}
                >
                  <StripCardLine title="Term deposit">
                    <Amount value={money(2_450_000, KZT)} currency={{ shortTitle: "KZT" }} />
                  </StripCardLine>
                </StripItem>
              </Strip>
            </div>
          </div>
        </Example>
        <Example title="Row states" className="lg:col-span-2">
          <StateMatrix
            rows={["row"] as const}
            states={["default", "hover", "focus", "selected"]}
            render={(_, state) => (
              <Row
                className="w-60"
                selected={state === "selected"}
                render={<button type="button" />}
                {...previewState(state)}
              >
                <IconChip color={categories[2].color}>
                  <BasketIcon />
                </IconChip>
                <RowContent>
                  <RowTitle>Restaurants</RowTitle>
                  <RowDescription>Halyk · Corner Café</RowDescription>
                </RowContent>
                <RowTrailing>
                  <Amount value={money(7100, KZT)} currency={{ shortTitle: "KZT" }} />
                </RowTrailing>
              </Row>
            )}
          />
        </Example>
      </div>
    </Section>
  );
}

function Controls() {
  const [arranging, setArranging] = useState(false);
  const [blocks, setBlocks] = useState([
    { id: "spending", label: "Spending", shown: true },
    { id: "transactions", label: "Transactions", shown: true },
  ]);
  const [period, setPeriod] = useState<(typeof periods)[number]>("1y");
  const [month, setMonth] = useState<Month>(currentMonth());
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const [compare, setCompare] = useState<CompareBase | undefined>(undefined);
  const options = comparisons(month, { today: isoDate(new Date()), startDay: 1, first: undefined });
  return (
    <Section
      id="product-controls"
      title="Product controls"
      description="Composed from the primitives: the page header, the period controls (a month, a year, a span of days), chips, the segmented control and shortcut keys."
    >
      <LayoutMenu
        title="Show on this page"
        layout={{
          parts: blocks.map((block) => ({
            ...block,
            show: (shown) =>
              setBlocks((prev) => prev.map((b) => (b.id === block.id ? { ...b, shown } : b))),
          })),
          changed: blocks.some((b) => !b.shown),
          reset: () => setBlocks((prev) => prev.map((b) => ({ ...b, shown: true }))),
        }}
        onArrange={() => setArranging(true)}
      >
        <Card>
          <CardContent className="text-muted-foreground">
            Right-click here to choose what a page shows.
          </CardContent>
        </Card>
      </LayoutMenu>
      <ArrangeDialog
        open={arranging}
        onOpenChange={setArranging}
        title="Customize page"
        description="Choose which blocks to show and in what order."
        items={blocks}
        onOrderChange={(order) =>
          setBlocks((prev) => order.flatMap((id) => prev.filter((b) => b.id === id)))
        }
        onShownChange={(id, shown) =>
          setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, shown } : b)))
        }
        onReset={() => setBlocks((prev) => prev.map((b) => ({ ...b, shown: true })))}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Example title="Page header" className="lg:col-span-2" stage="page">
          <PageHeader className="w-full">
            <PageHeaderTitle>Overview</PageHeaderTitle>
            <WrappedLink />
            <PageHeaderControls>
              <MonthPicker month={month} onMonthChange={setMonth} className="max-sm:w-full" />
            </PageHeaderControls>
          </PageHeader>
        </Example>
        <Example
          title="Header controls"
          caption="Every control a header or toolbar holds, top-aligned: each is one control tall (h-control), so their tops and bottoms line up."
          className="lg:col-span-2"
          stage="page"
        >
          <InputGroup className="w-64">
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput type="search" aria-label="Search" placeholder="Search" />
            <InputGroupAddon align="inline-end">
              <ShortcutKeys keys={["/"]} />
            </InputGroupAddon>
          </InputGroup>
          <Button>
            <PlusIcon data-icon="inline-start" />
            New
            <ShortcutKeys keys={["N"]} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              <ChartDonutIcon data-icon="inline-start" />
              Donut
              <CaretDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Donut</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <SegmentedControl
            aria-label="Period"
            value={period}
            values={periods}
            onValueChange={setPeriod}
          >
            {periods.map((p) => (
              <ToggleGroupItem key={p} value={p}>
                {p.toUpperCase()}
              </ToggleGroupItem>
            ))}
          </SegmentedControl>
          <KindSwitch kind={kind} onKindChange={setKind} />
          <Select items={[{ value: "KZT", label: "KZT" }]} defaultValue="KZT">
            <SelectTrigger aria-label="Currency" className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                <SelectItem value="KZT">KZT</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <MonthPicker month={month} onMonthChange={setMonth} />
          <FilterChip>
            <FilterChipKey>Account</FilterChipKey>
            <FilterChipLabel>Kaspi Gold</FilterChipLabel>
            <FilterChipRemove aria-label="Show every account" />
          </FilterChip>
          {/* a chip whose body is a button, as the editor's categories open their list to swap one */}
          <FilterChip>
            <FilterChipTrigger aria-label="Replace Food › Groceries">
              <FilterChipLabel>Food › Groceries</FilterChipLabel>
            </FilterChipTrigger>
            <FilterChipRemove aria-label="Remove Food › Groceries" />
          </FilterChip>
          {/* a filter that is on, in the row under a screen's controls: the name reopens its field */}
          <FilterChip size="sm">
            <FilterChipTrigger aria-label="Change Payee: Magnum">
              <FilterChipKey>Payee</FilterChipKey>
              <FilterChipLabel>Magnum</FilterChipLabel>
            </FilterChipTrigger>
            <FilterChipRemove aria-label="Remove Magnum" />
          </FilterChip>
        </Example>
        <Example
          title="Month picker"
          caption="Arrows step a month, or a quarter (Breakdown); the name opens a year of months. It stops at the first month with data."
        >
          <MonthPicker month={month} onMonthChange={setMonth} />
          <MonthPicker month={month} first={month} onMonthChange={setMonth} />
          <MonthPicker unit="quarter" month={month} onMonthChange={setMonth} />
        </Example>
        <Example
          title="Year picker"
          caption="The same stepper for a year, as the Plans table has it."
        >
          <YearPicker year={year} first={year - 3} onYearChange={setYear} />
        </Example>
        <Example
          title="Compare"
          caption="What the period is compared with: nothing until a base is picked, and nothing again when it is picked twice."
        >
          <MonthPicker
            month={month}
            onMonthChange={setMonth}
            footer={
              <CompareOptions base={compare} comparisons={options} onBaseChange={setCompare} />
            }
          />
        </Example>
        <Example title="Segmented control" caption="One value, always set.">
          <SegmentedControl
            aria-label="Period"
            value={period}
            values={periods}
            onValueChange={setPeriod}
          >
            {periods.map((p) => (
              <ToggleGroupItem key={p} value={p}>
                {p.toUpperCase()}
              </ToggleGroupItem>
            ))}
          </SegmentedControl>
        </Example>
        <PeriodPickers />
        <EditorParts />
        <Example title="Filter chips">
          <FilterChip>
            <FilterChipKey>Account</FilterChipKey>
            <FilterChipLabel>Kaspi Gold</FilterChipLabel>
            <FilterChipRemove aria-label="Show every account" />
          </FilterChip>
          {/* a chip whose body is a button, as the editor's categories open their list to swap one */}
          <FilterChip>
            <FilterChipTrigger aria-label="Replace Food › Groceries">
              <FilterChipLabel>Food › Groceries</FilterChipLabel>
            </FilterChipTrigger>
            <FilterChipRemove aria-label="Remove Food › Groceries" />
          </FilterChip>
          <FilterChip>
            <FilterChipLabel>
              A very long account name that has to truncate somewhere
            </FilterChipLabel>
            <FilterChipRemove />
          </FilterChip>
        </Example>
        <Example title="Shortcut keys" caption="One cap per key; hidden on touch-first devices.">
          <ShortcutKeys keys={["⌘", "K"]} />
          <ShortcutKeys keys={["⌥", "1"]} />
          <ShortcutKeys keys={["⇧", "H"]} />
          <ShortcutKeys keys={["/"]} />
        </Example>
        <Example title="Logo" caption="The q in logo gold in both themes; the m in ink.">
          <Logo className="h-5" aria-label="AqMoney" />
          <Logo className="h-8" aria-label="AqMoney" />
        </Example>
      </div>
    </Section>
  );
}

// A preset, and days picked; the data starts two years back.
function PeriodPickers() {
  const today = isoDate(new Date());
  const first = shiftDate(today, -730);
  const [preset, setPreset] = useState<Period>("1y");
  const [days, setDays] = useState<Period>({
    first: shiftDate(today, -40),
    last: shiftDate(today, -10),
  });
  return (
    <Example
      title="Period picker"
      caption="The same stepper for a span of days: the arrows step to the span of the same length before and after; the name opens the screen's presets beside a range calendar."
    >
      {[
        { period: preset, set: setPreset },
        { period: days, set: setDays },
      ].map(({ period, set }, index) => (
        <PeriodPicker
          key={index}
          period={period}
          resolve={(of) => resolvePeriod(of, { today, first })}
          presets={["1m", "3m", "ytd", "1y", "last-year", "all"]}
          first={first}
          today={today}
          onPeriodChange={set}
        />
      ))}
    </Example>
  );
}

function Editing() {
  const [icon, setIcon] = useState<string | null>("1016_coffee_cup");
  const [color, setColor] = useState<number | null>(0x4db6ac);
  const [sheet, setSheet] = useState(false);
  const paint = color === null ? categories[1].color : tagColor(color);
  return (
    <Section
      id="editing"
      title="Editing a list"
      description="Categories and payees: a record opens in an editor sheet, and a category picks ZenMoney's icon and colour."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Example
          title="Category icon"
          caption="A button showing the chosen icon opens the grid of ZenMoney's icons, No icon first; arrows move, Enter picks."
        >
          <CategoryIconPicker value={icon} onValueChange={setIcon} color={paint ?? ""} />
          <CategoryIconPicker value={null} onValueChange={() => {}} color={categories[3].color} />
        </Example>
        <Example
          title="Category colour"
          caption="Automatic (the parent's, else one of the app's), then ZenMoney colours; a colour another client set is kept as the first choice."
        >
          <CategoryColorPicker
            aria-label="Colour"
            value={color}
            onValueChange={setColor}
            auto={categories[1].color}
          />
          <CategoryColorPicker
            aria-label="Colour, not one of ours"
            value={0x123456}
            onValueChange={() => {}}
            auto={categories[1].color}
          />
        </Example>
        <Example
          title="Editor sheet"
          caption="From the right, the pane's width; the whole screen on a phone. Its open state lives in the URL on a screen."
        >
          <Button variant="secondary" onClick={() => setSheet(true)}>
            Open an editor sheet
          </Button>
          {sheet && (
            <EditorSheet onClose={() => setSheet(false)}>
              <EditorSheetHeader onClose={() => setSheet(false)}>Edit category</EditorSheetHeader>
              <EditorSheetBody>
                <p className="text-muted-foreground">Fields go here.</p>
              </EditorSheetBody>
              <EditorSheetFooter>
                <Button variant="destructive">Delete</Button>
                <Button variant="ghost">Merge into…</Button>
                <Button className="ml-auto" onClick={() => setSheet(false)}>
                  Save
                </Button>
              </EditorSheetFooter>
            </EditorSheet>
          )}
        </Example>
      </div>
    </Section>
  );
}

function Rules() {
  const caption = "text-muted-foreground";
  return (
    <Section id="rules" title="Do and don't" description="The rules that are easiest to break.">
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Expenses are plain ink" verdict="do">
          <Amount value={money(23456.78, KZT)} currency={{ shortTitle: "KZT" }} />
        </Example>
        <Example title="Colour an expense red" verdict="dont">
          <Amount value={money(23456.78, KZT)} currency={{ shortTitle: "KZT" }} tone="negative" />
          <span className={caption}>Red means a negative balance or an overspend.</span>
        </Example>
        <Example title="One primary action" verdict="do">
          <Button>Save</Button>
          <Button variant="ghost">Duplicate</Button>
        </Example>
        <Example title="Two primary actions side by side" verdict="dont">
          <Button>Save</Button>
          <Button>Duplicate</Button>
        </Example>
        <Example title="A whole amount has no minor units" verdict="do">
          <span className="tabular-nums">37 300 ₸</span>
        </Example>
        <Example title="Zero minor units, or a ≈" verdict="dont">
          <span className="tabular-nums">≈ 37 300.00 ₸</span>
        </Example>
      </div>
    </Section>
  );
}

// The overview, rebuilt from the tokens and components only.
function Screen() {
  const [month, setMonth] = useState<Month>(currentMonth());
  return (
    <Section
      id="screen"
      title="Screen"
      description="The rail, the accounts panel and the main zone, from the components on this page."
    >
      <div className="flex min-h-[560px] gap-3 overflow-hidden rounded-3xl bg-background p-3 ring-1 ring-border max-md:flex-col">
        <nav className="flex shrink-0 flex-col items-center gap-2 max-md:hidden sm:w-14">
          <div className="flex h-14 items-center">
            <Logo className="h-4.5" aria-label="AqMoney" />
          </div>
          <RailItem label="Overview" shortcut={screenShortcuts[0]} side="right" active>
            <Button variant="quiet" size="icon-lg">
              <SquaresFourIcon />
            </Button>
          </RailItem>
          <RailItem label="Transactions" shortcut={screenShortcuts[1]} side="right">
            <Button variant="quiet" size="icon-lg">
              <ArrowsLeftRightIcon />
            </Button>
          </RailItem>
          <span className="flex-1" />
          <RailItem label="Command menu" shortcut={shortcuts.palette} side="right">
            <Button variant="quiet" size="icon-lg">
              <CommandIcon />
            </Button>
          </RailItem>
          <Button variant="quiet" size="icon-lg" aria-label="Sync now">
            <ArrowsClockwiseIcon />
          </Button>
          <RailItem label="Settings" side="right">
            <Button variant="quiet" size="icon-lg">
              <GearSixIcon />
            </Button>
          </RailItem>
        </nav>
        <aside className="flex w-72 shrink-0 flex-col gap-5 rounded-2xl bg-surface py-5 max-lg:hidden">
          <div className="relative flex flex-col gap-1 px-5">
            <span className="text-muted-foreground">Balance</span>
            <Amount
              value={money(2113376.21, KZT)}
              currency={{ shortTitle: "KZT" }}
              size="headline"
            />
            <PanelToggle expanded onToggle={() => {}} className="absolute -top-1 right-3" />
          </div>
          <div className="flex flex-col px-2">
            <div className="flex h-11 items-center justify-between px-3">
              <span className="type-label text-muted-foreground">Cards and accounts</span>
            </div>
            {accounts.slice(0, 3).map((a) => (
              <Row key={a.value} density="compact">
                <AccountGlyph type="ccard" />
                <RowContent>
                  <RowTitle>{a.label}</RowTitle>
                </RowContent>
                <RowTrailing>
                  <Amount value={a.balance} currency={currencyOf(a.balance)} />
                </RowTrailing>
              </Row>
            ))}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <PageHeader>
            <PageHeaderTitle>Overview</PageHeaderTitle>
            <PageHeaderControls>
              <MonthPicker month={month} onMonthChange={setMonth} className="max-sm:w-full" />
            </PageHeaderControls>
          </PageHeader>
          <Card>
            <CardContent>
              <StatGroup>
                <Stat>
                  <StatLabel>Income</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(648000, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      tone="income"
                      size="headline"
                    />
                  </StatValue>
                  <StatDetail>4% more than the month before</StatDetail>
                </Stat>
                <Stat>
                  <StatLabel>Expenses</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(412600, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      size="headline"
                    />
                  </StatValue>
                  <StatDetail>8% less than the month before</StatDetail>
                </Stat>
                <Stat>
                  <StatLabel>Moved to savings</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(160000, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      tone="transfer"
                      size="headline"
                    />
                  </StatValue>
                  <StatDetail>25% of income</StatDetail>
                </Stat>
              </StatGroup>
            </CardContent>
          </Card>
          <Card className="flex-1">
            <CardHeader>
              <CardTitle>Latest</CardTitle>
              <CardAction>
                <InputGroup className="w-52 max-sm:hidden">
                  <InputGroupAddon>
                    <MagnifyingGlassIcon />
                  </InputGroupAddon>
                  <InputGroupInput aria-label="Search" placeholder="Search" />
                </InputGroup>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col px-3">
              {transactions.slice(0, 3).map((t, index) => (
                <Row key={t.id}>
                  <IconChip color={t.category?.color} tone="transfer">
                    {index === 1 ? <ArrowsLeftRightIcon /> : <BasketIcon />}
                  </IconChip>
                  <RowContent>
                    <RowTitle>{t.title}</RowTitle>
                    <RowDescription>{t.detail}</RowDescription>
                  </RowContent>
                  <RowTrailing>
                    <Amount value={t.amount} currency={currencyOf(t.amount)} tone={t.tone} />
                  </RowTrailing>
                </Row>
              ))}
            </CardContent>
          </Card>
          <div className="flex justify-end">
            <Button>
              <PlusIcon data-icon="inline-start" />
              New transaction
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}

export function Product() {
  return (
    <>
      <Amounts />
      <Rows />
      <Controls />
      <Editing />
      <Charts />
      <Rules />
      <Screen />
    </>
  );
}

// The transaction editor's parts (DESIGN.md, Editor): the signed amount, category chips, and the
// stack of filled rows without labels over them. The editor itself needs a session, so its pieces
// are shown here on made-up data.
function EditorParts() {
  const [date, setDate] = useState(() => new Date());
  const [account, setAccount] = useState<string>(accounts[0].value);
  const chosen = accounts.find((a) => a.value === account) ?? accounts[0];
  const [amount, setAmount] = useState("18 640");
  const editor = useRef<HTMLDivElement>(null);
  const [keypad, setKeypad] = useState(true);
  return (
    <Example
      title="Editor"
      caption="Amount, category chips, filled rows, an invalid one last; a touch screen's keypad."
      className="lg:col-span-2"
    >
      <div ref={editor} className="flex w-full max-w-96 flex-col gap-2">
        <div className="flex flex-col items-center gap-3 py-3">
          <AmountInput
            aria-label="Amount"
            currency="KZT"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <FilterChip>
              <IconChip size="sm" color={categories[1].color}>
                <BasketIcon />
              </IconChip>
              <FilterChipLabel>Food › Groceries</FilterChipLabel>
              <FilterChipRemove aria-label="Remove Food › Groceries" />
            </FilterChip>
            <Button variant="secondary" size="icon" aria-label="Add a category">
              <PlusIcon />
            </Button>
          </div>
        </div>
        <Select
          items={accounts.map((a) => ({ value: a.value, label: a.label }))}
          value={account}
          onValueChange={(next: string | null) => next && setAccount(next)}
        >
          <SelectTrigger variant="filled" aria-label="Account" className="w-full">
            <SelectValue className="-ml-1.5">
              <AccountGlyph type="ccard" />
              <span className="truncate">{chosen.label}</span>
            </SelectValue>
            <span className="ml-auto pl-2">
              <Amount
                value={chosen.balance}
                currency={currencyOf(chosen.balance)}
                tone="muted"
                size="label"
              />
            </span>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {accounts.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <DatePicker variant="filled" value={date} onValueChange={setDate}>
          17:00
        </DatePicker>
        <InputGroup variant="filled">
          <InputGroupAddon>
            <StorefrontIcon />
          </InputGroupAddon>
          <InputGroupInput aria-label="Payee" placeholder="Who was paid or who paid" />
        </InputGroup>
        <InputGroup variant="filled">
          <InputGroupTextarea aria-label="Comment" rows={1} placeholder="Add a comment" />
          <InputGroupAddon>
            <ChatTextIcon />
          </InputGroupAddon>
        </InputGroup>
        <InputGroup variant="filled">
          <InputGroupInput aria-label="Amount received" aria-invalid defaultValue="12+" />
          <InputGroupAddon align="inline-end">
            <InputGroupText>USDT</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <p className="pt-3 text-center type-label font-normal text-muted-foreground">
          Created 3 December 2026 at 12:58
          <br />1 USDT = 451.95 ₸
        </p>
        <Button variant="outline" onClick={() => setKeypad((shown) => !shown)}>
          Keypad
        </Button>
        {keypad && (
          <Keypad
            decimalMark="."
            onKey={(key) => {
              const input = editor.current?.querySelector("input");
              if (input) typeKey(input, key);
            }}
            onEquals={() => {
              const result = evaluateAmount(amount);
              if (result !== null) setAmount(amountInputText(result, "en"));
            }}
            onHide={() => setKeypad(false)}
          />
        )}
      </div>
    </Example>
  );
}
