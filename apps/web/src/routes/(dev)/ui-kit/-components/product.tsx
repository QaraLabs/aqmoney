import {
  IoAdd,
  IoBasket,
  IoChatbox,
  IoChevronDown,
  IoGrid,
  IoHome,
  IoPieChart,
  IoSearch,
  IoSettings,
  IoStorefront,
  IoWallet,
} from "react-icons/io5";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { PiggyBankIcon, SwapIcon } from "#/components/icons.tsx";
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
import { RailMark } from "#/components/blocks/app-rail/index.ts";
import {
  FilterPill,
  FilterPillLabel,
  FilterPillRemove,
  FilterPillTrigger,
} from "#/components/filter-pill.tsx";
import { CategoryIcon } from "#/components/category-glyph.tsx";
import { FigureTab, FigureTabs } from "#/components/figure-tabs.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { PhoneMark, SettingsLink } from "#/components/phone-header.tsx";
import { Logo } from "#/components/logo.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { AmountInput } from "#/components/money/amount-input.tsx";
import { HeroAmount } from "#/components/money/hero-amount.tsx";
import { Keypad, typeKey } from "#/components/money/keypad.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ScrollBox } from "#/components/scroll-box.tsx";
import { BarsSkeleton, RingSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { comparisons } from "@aqmoney/core/lib/compare.ts";
import type { CompareBase } from "@aqmoney/core/lib/compare.ts";
import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
} from "#/components/page.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  StatAction,
  StatCard,
  StatCards,
  StatDetail,
  StatLabel,
  StatRow,
  StatRowLabel,
  StatRows,
  StatRowValue,
  StatValue,
} from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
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
import { Toggle } from "#/components/ui/toggle.tsx";
import { tagColor } from "@aqmoney/core/lib/category.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { CURRENCY_FORMATS, formatMoney, money } from "@aqmoney/core/lib/money.ts";
import { currentMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { resolvePeriod } from "@aqmoney/core/lib/period.ts";
import type { Period } from "@aqmoney/core/lib/period.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";

import { KZT, USDT, accounts, categories, currencyOf, transactions } from "./fixtures.ts";
import { Charts } from "./charts.tsx";
import { Example, previewState, Section, StateMatrix } from "./showcase.tsx";

const tones = ["plain", "income", "negative", "savings", "transfer", "muted"] as const;
const sizes = ["label", "body", "title", "headline", "display"] as const;
const periods = ["1m", "3m", "ytd", "1y", "all"] as const;
// Logos with their own ground and without one (dark marks on nothing), to check the backing.
const logoSamples = [4624, 4902, 15_395, 12_574, 15_371, 15_380, 15_538, 15_620, 15_654, 15_693];
const iconSamples = ["1008_lunch", "3004_taxi", "5401_exterior", "6502_pill", "9013_portfolio"];

function Amounts() {
  const scrollBox = useRef<HTMLDivElement>(null);
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const example = money(-123_456.78, KZT);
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
                  : money(tone === "plain" ? 31_240 : 160_000, KZT);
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
                value={money(8_519_200, KZT)}
                currency={{ shortTitle: "KZT" }}
                size={size}
              />
            ))}
            <Amount value={money(61.4, USDT)} currency={{ shortTitle: "USDT" }} />
            <Amount
              value={money(3_940_000, KZT)}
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
        <Example title="The figure of a phone’s page" caption="Smaller the longer it is written.">
          <div className="@container w-full max-w-88 text-center">
            <HeroAmount
              value={money(5_140_553, KZT)}
              ledger={{ currencyOf: (id) => currencyOf(money(0, id)) }}
            />
          </div>
        </Example>
        <Example title="Delta pill">
          <DeltaPill tone="income">+6.7%</DeltaPill>
          <DeltaPill tone="negative">+12%</DeltaPill>
          <DeltaPill tone="savings">+1 365 040 ₸ · 19.1%</DeltaPill>
          <DeltaPill>0%</DeltaPill>
        </Example>
        <Example
          title="Category icons"
          caption="A filled icon on a solid disc of its colour: 40px, or 28px in compact rows."
        >
          <IconChip color={categories[0].color}>
            <IoHome />
          </IconChip>
          <IconChip color={categories[1].color}>
            <IoBasket />
          </IconChip>
          <IconChip tone="transfer">
            <SwapIcon />
          </IconChip>
          <IconChip tone="transfer">
            <PiggyBankIcon />
          </IconChip>
          <IconChip tone="savings">
            <SwapIcon />
          </IconChip>
          <IconChip tone="income">
            <IoWallet />
          </IconChip>
          <IconChip color={categories[4].color}>
            <span className="type-label">T</span>
          </IconChip>
        </Example>
        <Example
          title="Bank logos and category icons"
          caption="An account's logo is drawn bare at its own shape, in the row's icon slot; cash, an unknown bank and a logo that fails show the type's glyph bare in muted ink. A category's icon is our filled glyph for its ZenMoney id, on a disc of the category's colour, 40 or 28px."
        >
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {logoSamples.map((company) => (
                <AccountGlyph key={company} type="ccard" company={company} />
              ))}
              <AccountGlyph type="cash" company={logoSamples[0]} />
              <AccountGlyph type="ccard" company={1} />
              <AccountGlyph type="deposit" savings />
              <AccountGlyph type="deposit" icon={15_492} savings />
              <AccountGlyph type="deposit" icon="star" savings />
              <AccountGlyph type="debt" />
            </div>
            {(["default", "sm"] as const).map((size) => (
              <div key={size} className="flex flex-wrap items-center gap-2">
                {iconSamples.map((icon, i) => (
                  <IconChip key={icon} size={size} color={categories[i % categories.length]?.color}>
                    <CategoryIcon icon={icon} />
                  </IconChip>
                ))}
              </div>
            ))}
          </div>
        </Example>
        <Example
          title="Payee logos"
          caption="A payee's logo is its website's icon, 24px in a 32px slot in a picker; a payee with no website named, or one with no icon, shows a shop, or a person for someone owed. On the Payees list the logo stands in for the initial."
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
          title="Loading"
          caption="The shapes of what is coming, at its own sizes: a ring with its list, and bars."
        >
          <div className="flex w-full flex-col gap-10">
            <RingSkeleton rows={5} />
            <BarsSkeleton className="h-24" />
          </div>
        </Example>
        <Example
          title="Scroll box"
          caption="A long list in a section scrolls, and an end with more beyond it fades. On a phone the page scrolls instead."
        >
          <ScrollBox ref={scrollBox} className="w-full sm:max-h-52">
            <RowsSkeleton count={8} described />
          </ScrollBox>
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
                  value={money(356_238, KZT)}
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
                  value={money(952_452, KZT)}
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
          <FigureSwitch />
          <StatRows className="w-full max-w-80">
            <StatRow>
              <StatRowLabel>
                <ChartSwatch color="var(--foreground)" />
                Spent
              </StatRowLabel>
              <StatRowValue>
                <Amount value={money(412_600, KZT)} currency={{ shortTitle: "KZT" }} />
              </StatRowValue>
            </StatRow>
            <StatRow>
              <StatRowLabel>
                <ChartSwatch color="var(--on-surface-variant)" shape="dashed" />
                Plan
              </StatRowLabel>
              <StatRowValue>
                <Amount value={money(520_000, KZT)} currency={{ shortTitle: "KZT" }} />
              </StatRowValue>
            </StatRow>
          </StatRows>
        </Example>
      </div>
    </Section>
  );
}

function FigureSwitch() {
  const [kind, setKind] = useState<BreakdownKind>("expense");
  return (
    <div className="w-full max-w-88">
      <FigureTabs
        aria-label="Income or expenses"
        values={["income", "expense"]}
        value={kind}
        onValueChange={setKind}
        longest={10}
      >
        <FigureTab
          value="income"
          label="Income"
          amount={money(869_813, KZT)}
          currency={currencyOf(money(0, KZT))}
          tone="income"
          detail="+13% vs November"
        />
        <FigureTab
          value="expense"
          label="Expenses"
          amount={money(481_806, KZT)}
          currency={currencyOf(money(0, KZT))}
          detail="+6% vs November"
        />
      </FigureTabs>
    </div>
  );
}

function Rows() {
  const [showArchived, setShowArchived] = useState(false);
  return (
    <Section
      id="rows"
      title="Rows"
      description="60px rows with a 40px icon, 40px compact rows with a 28px one and 36px rows in the desktop sidebar, with no line between them. Hover is the wash, selection the selected fill, both hanging 12px outside the text."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Example title="Transactions" stage="page">
          <Card className="w-full gap-2 px-3 py-3">
            {transactions.map((t, index) => (
              <Row key={t.id} selected={index === 2} render={<button type="button" />}>
                {t.category ? (
                  <IconChip color={t.category.color}>
                    {index === 0 ? <IoHome /> : <IoBasket />}
                  </IconChip>
                ) : (
                  <IconChip tone={t.tone === "income" ? "income" : "transfer"}>
                    {t.tone === "income" ? <IoWallet /> : <SwapIcon />}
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
                <Amount value={money(420_000, KZT)} currency={currencyOf(money(420_000, KZT))} />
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
          caption="The account section of the folded sidebar: a chip per account, groups apart by a short rule, the selected one on its square. Hover or focus a chip for its card: the name and balance, and the converted amount for another currency."
          stage="page"
        >
          <div className="flex h-[26rem]">
            <div className="w-rail shrink-0">
              <Strip>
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
                  <IoBasket />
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
  const options = comparisons(month, { today: useToday(), startDay: 1, first: undefined });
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
            <PageHeaderControls>
              <MonthPicker month={month} onMonthChange={setMonth} className="max-sm:w-full" />
            </PageHeaderControls>
          </PageHeader>
        </Example>
        <Example
          title="A phone's header"
          caption="On its three main screens: the mark, what the screen is narrowed by, and Settings. Only under sm."
          className="sm:hidden"
          stage="page"
        >
          <PageHeader className="w-full">
            <PhoneMark />
            <PageHeaderTitle />
            <SettingsLink />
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
              <IoSearch />
            </InputGroupAddon>
            <InputGroupInput type="search" aria-label="Search" placeholder="Search" />
            <InputGroupAddon align="inline-end">
              <ShortcutKeys keys={["/"]} />
            </InputGroupAddon>
          </InputGroup>
          <Button>
            <IoAdd data-icon="inline-start" />
            New
            <ShortcutKeys keys={["N"]} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              <IoPieChart data-icon="inline-start" />
              Donut
              <IoChevronDown data-icon="inline-end" />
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
          caption="The same stepper for a year, as Budget's table has it."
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
        <Example
          title="Filter pills"
          caption="Off, a field's name and its menu; on, the value picked and ×. A switch has no menu. A long name truncates."
        >
          <FilterPill>
            <FilterPillTrigger>Category</FilterPillTrigger>
          </FilterPill>
          <FilterPill active>
            <FilterPillTrigger aria-label="Change Account: Kaspi Gold">
              <IoWallet aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <FilterPillLabel>Kaspi Gold</FilterPillLabel>
            </FilterPillTrigger>
            <FilterPillRemove aria-label="Remove Kaspi Gold" />
          </FilterPill>
          <FilterPill>
            <FilterPillTrigger menu={false}>Uncategorised</FilterPillTrigger>
          </FilterPill>
          <FilterPill active>
            <FilterPillTrigger>
              <FilterPillLabel>
                A very long account name that has to truncate somewhere
              </FilterPillLabel>
            </FilterPillTrigger>
            <FilterPillRemove />
          </FilterPill>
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
  const today = useToday();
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
  const [color, setColor] = useState<number | null>(0x4d_b6_ac);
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
          caption="A button showing the chosen icon opens the grid of icons, No icon first; arrows move, Enter picks."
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
            value={0x12_34_56}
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
          <Amount value={money(23_456.78, KZT)} currency={{ shortTitle: "KZT" }} />
        </Example>
        <Example title="Colour an expense red" verdict="dont">
          <Amount value={money(23_456.78, KZT)} currency={{ shortTitle: "KZT" }} tone="negative" />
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
      description="One sidebar for destinations and balances, and the screen on its panel."
    >
      <div className="flex min-h-[560px] overflow-hidden rounded-panel bg-background p-2 ring-1 ring-border max-md:flex-col">
        <aside className="flex w-sidebar shrink-0 flex-col gap-4 p-3 pl-1 max-lg:hidden">
          <div className="flex h-10 items-center">
            <PanelToggle expanded onToggle={() => {}} />
            <RailMark />
          </div>
          <nav className="flex flex-col gap-0.5">
            <Button
              size="sidebar"
              variant="quiet"
              className="data-active:bg-surface-raised data-active:text-foreground"
              data-active
            >
              <IoGrid />
              Overview
            </Button>
            <Button size="sidebar" variant="quiet">
              <SwapIcon />
              Transactions
            </Button>
          </nav>
          <div className="flex items-center justify-between px-3">
            <span className="type-label text-muted-foreground">Balance</span>
            <Amount
              value={money(2_113_376.21, KZT)}
              currency={{ shortTitle: "KZT" }}
              size="title"
            />
          </div>
          <div className="flex flex-col">
            <span className="px-3 type-label text-muted-foreground">Accounts</span>
            {accounts.slice(0, 3).map((a) => (
              <Row key={a.value} density="sidebar">
                <RowContent>
                  <RowTitle>{a.label}</RowTitle>
                </RowContent>
                <RowTrailing>
                  <Amount
                    value={a.balance}
                    currency={currencyOf(a.balance)}
                    size="label"
                    tone="muted"
                  />
                </RowTrailing>
              </Row>
            ))}
          </div>
          <Button className="mt-auto" variant="quiet" size="sidebar">
            <IoSettings />
            Settings
          </Button>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-10 rounded-panel bg-surface px-10 pb-10">
          <PageHeader>
            <PageHeaderTitle>
              <MonthPicker title month={month} onMonthChange={setMonth} />
            </PageHeaderTitle>
            <PageHeaderActions>
              <Button>
                <IoAdd data-icon="inline-start" />
                New
              </Button>
            </PageHeaderActions>
          </PageHeader>
          <StatCards>
            <StatCard>
              <StatLabel>Income</StatLabel>
              <StatValue>
                <Amount
                  value={money(648_000, KZT)}
                  currency={{ shortTitle: "KZT" }}
                  tone="income"
                  size="headline"
                />
              </StatValue>
              <StatDetail>4% more than the month before</StatDetail>
            </StatCard>
            <StatCard>
              <StatLabel>Expenses</StatLabel>
              <StatValue>
                <Amount
                  value={money(412_600, KZT)}
                  currency={{ shortTitle: "KZT" }}
                  size="headline"
                />
              </StatValue>
              <StatDetail>8% less than the month before</StatDetail>
            </StatCard>
            <StatCard>
              <StatLabel>Moved to savings</StatLabel>
              <StatValue>
                <Amount
                  value={money(160_000, KZT)}
                  currency={{ shortTitle: "KZT" }}
                  tone="transfer"
                  size="headline"
                />
              </StatValue>
              <StatDetail>25% of income</StatDetail>
            </StatCard>
          </StatCards>
          <Card className="flex-1">
            <CardHeader>
              <CardTitle>Latest</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="list-bleed flex flex-col">
                {transactions.slice(0, 3).map((t, index) => (
                  <Row key={t.id}>
                    <IconChip color={t.category?.color} tone="transfer">
                      {index === 1 ? <SwapIcon /> : <IoBasket />}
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
              </div>
            </CardContent>
          </Card>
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
            <Toggle variant="chip" size="sm" defaultPressed>
              <IconChip size="sm" color={categories[1].color}>
                <IoBasket />
              </IconChip>
              Food › Groceries
            </Toggle>
            <Button variant="secondary" size="icon" aria-label="Add a category">
              <IoAdd />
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
            <IoStorefront />
          </InputGroupAddon>
          <InputGroupInput aria-label="Payee" placeholder="Who was paid or who paid" />
        </InputGroup>
        <InputGroup variant="filled">
          <InputGroupTextarea aria-label="Comment" rows={1} placeholder="Add a comment" />
          <InputGroupAddon>
            <IoChatbox />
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
              if (input) {
                typeKey(input, key);
              }
            }}
          />
        )}
      </div>
    </Example>
  );
}
