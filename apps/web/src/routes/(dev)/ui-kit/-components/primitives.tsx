import {
  IoAdd,
  IoArrowForward,
  IoChevronDown,
  IoClose,
  IoCopy,
  IoEllipsisHorizontal,
  IoFileTray,
  IoFilter,
  IoFunnel,
  IoOpen,
  IoPencil,
  IoPieChart,
  IoSearch,
  IoTrash,
  IoWallet,
  IoWarning,
} from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { CopyButton } from "#/components/copy-button.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardLines,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "#/components/ui/command.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuEmpty,
  DropdownMenuFilter,
  DropdownMenuGroup,
  DropdownMenuInput,
  DropdownMenuItem,
  DropdownMenuList,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { AccountKeyInput, PasswordInput, ZenMoneyTokenInput } from "#/components/secret-input.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { Kbd, KbdGroup } from "#/components/ui/kbd.tsx";
import { Label } from "#/components/ui/label.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Slider } from "#/components/ui/slider.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { currentMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";

import { accounts, categories, payees } from "./fixtures.ts";
import { Example, previewState, Section, StateMatrix } from "./showcase.tsx";

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "quiet",
  "destructive",
  "link",
] as const;
const fieldStates = ["default", "hover", "focus", "disabled", "invalid"] as const;
const categoryItems = categories.map((c) => c.value);
const categoryLabel = (value: string) => categories.find((c) => c.value === value)?.label ?? "";

export function Primitives() {
  const locale = useSelector(localeAtom);
  const [date, setDate] = useState(() => new Date(2026, 11, 2, 12));
  const [month, setMonth] = useState<Month>(currentMonth());
  const [account, setAccount] = useState<string | null>("kaspi");
  // Controlled from "none", so the inline menu does not scroll its first item into view on load.
  const [command, setCommand] = useState("none");

  return (
    <>
      <Section
        id="actions"
        title="Actions"
        description="One primary action per group. The primary button is ink on black in dark and inverse in light; there is no brand-coloured button."
      >
        <Example title="Button" caption="Variant by state, pinned without interaction.">
          <StateMatrix
            rows={buttonVariants}
            states={["default", "hover", "focus", "active", "disabled", "loading"]}
            render={(variant, state) => (
              <Button variant={variant} {...previewState(state === "loading" ? "disabled" : state)}>
                {state === "loading" && <Spinner data-icon="inline-start" />}
                Save
              </Button>
            )}
          />
        </Example>
        <div className="grid gap-4 lg:grid-cols-2">
          <Example title="Sizes" caption="xs 28 · sm 36 · default 40 · lg 48">
            <Button size="xs">Extra small</Button>
            <Button size="sm">Small</Button>
            <Button>Default</Button>
            <Button size="lg">Large</Button>
          </Example>
          <Example
            title="With icons and keys"
            caption="Icons carry data-icon; a shortcut sits inside."
          >
            <Button>
              <IoAdd data-icon="inline-start" />
              New
              <KbdGroup>
                <Kbd>N</Kbd>
              </KbdGroup>
            </Button>
            <Button variant="outline">
              Source
              <IoOpen data-icon="inline-end" />
            </Button>
            <Button variant="quiet" size="icon" aria-label="Edit">
              <IoPencil />
            </Button>
            <Button variant="secondary" size="icon-sm" aria-label="Copy">
              <IoCopy />
            </Button>
            <CopyButton variant="secondary" text="ABCD-EFGH-JKLM" failed="Could not copy" />
            <Button variant="destructive">
              <IoTrash data-icon="inline-start" />
              Delete
            </Button>
          </Example>
          <Example
            title="On a phone"
            caption="bar on a piece of glass, bar-action and icon-header on their own, close on a sheet, a category as a circle"
          >
            <div className="flex h-15.5 rounded-full p-1 material">
              <Button variant="quiet" size="bar" className="w-20" aria-current="page">
                <IoWallet />
                Budget
              </Button>
              <Button variant="quiet" size="bar" className="w-20">
                <IoPieChart />
                Insights
              </Button>
            </div>
            <Button variant="glass" size="bar-action" aria-label="New transaction">
              <IoAdd />
            </Button>
            <Button variant="glass" size="icon-header" aria-label="Filters">
              <IoFilter />
            </Button>
            <Button variant="close" size="icon-sm" aria-label="Close">
              <IoClose />
            </Button>
            <Toggle variant="circle" size="circle" defaultPressed className="max-w-20">
              <IconChip size="lg" color="var(--category-1)">
                <IoWallet />
              </IconChip>
              Salary
            </Toggle>
          </Example>
          <Example
            title="Toggle and toggle group"
            caption="A pressed toggle takes the selected fill."
          >
            <Toggle aria-label="Bold">B</Toggle>
            <Toggle variant="chip" defaultPressed>
              Chip
            </Toggle>
            <Toggle defaultPressed aria-label="Pressed">
              On
            </Toggle>
            <ToggleGroup defaultValue={["month"]} spacing={1}>
              <ToggleGroupItem value="week">Week</ToggleGroupItem>
              <ToggleGroupItem value="month">Month</ToggleGroupItem>
              <ToggleGroupItem value="year">Year</ToggleGroupItem>
            </ToggleGroup>
            {/* size="icon": one control square, for grids of icons or colours */}
            <ToggleGroup defaultValue={["b"]} spacing={1} size="icon">
              <ToggleGroupItem value="a" aria-label="A">
                A
              </ToggleGroupItem>
              <ToggleGroupItem value="b" aria-label="B">
                B
              </ToggleGroupItem>
              <ToggleGroupItem value="c" aria-label="C">
                C
              </ToggleGroupItem>
            </ToggleGroup>
          </Example>
          <Example title="Badge and key caps">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="income">+6.7%</Badge>
            <Badge variant="negative">−2.1%</Badge>
            <Badge variant="savings">Savings</Badge>
            <Badge variant="transfer">Transfer</Badge>
            <KbdGroup>
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
            <Kbd>Esc</Kbd>
          </Example>
          <Example
            title="Key caps on every surface"
            caption="One cap per key at the stock small size, tinted from the ink beneath it: in text, buttons, a field and the rail's tooltip. Symbols on a Mac, names elsewhere."
            className="lg:col-span-2"
          >
            <KbdGroup>
              <Kbd>⌥</Kbd>
              <Kbd>4</Kbd>
            </KbdGroup>
            <KbdGroup>
              <Kbd>Alt</Kbd>
              <Kbd>4</Kbd>
            </KbdGroup>
            <Button>
              <IoAdd data-icon="inline-start" />
              New
              <Kbd>N</Kbd>
            </Button>
            <Button variant="secondary">
              Save
              <KbdGroup>
                <Kbd>Ctrl</Kbd>
                <Kbd>Enter</Kbd>
              </KbdGroup>
            </Button>
            <Button variant="outline">
              Save
              <KbdGroup>
                <Kbd>⌘</Kbd>
                <Kbd>↵</Kbd>
              </KbdGroup>
            </Button>
            <InputGroup className="w-56">
              <InputGroupInput aria-label="Search" placeholder="Search" />
              <InputGroupAddon align="inline-end">
                <Kbd>/</Kbd>
              </InputGroupAddon>
            </InputGroup>
            {/* held open, so the tooltip's label and caps can be read in both themes */}
            <Tooltip open>
              <TooltipTrigger
                render={<Button variant="quiet" size="icon-lg" aria-label="Breakdown" />}
              >
                <IoPieChart />
              </TooltipTrigger>
              <TooltipContent side="right">
                Breakdown
                <KbdGroup>
                  <Kbd>⌥</Kbd>
                  <Kbd>4</Kbd>
                </KbdGroup>
              </TooltipContent>
            </Tooltip>
          </Example>
        </div>
      </Section>

      <Section
        id="inputs"
        title="Inputs"
        description="Fields are a 1px border with no fill, strong enough to read on every surface (3:1). Hover adds the wash, focus a gold ring."
      >
        <Example
          title="Input"
          caption="Every field state. In an input group the group is the field: its hover wash runs under the addons, edge to edge."
        >
          <StateMatrix
            rows={["input", "figure", "input group"] as const}
            states={fieldStates}
            render={(row, state) =>
              row === "input" ? (
                <Input
                  className="w-44"
                  placeholder="Green Market"
                  aria-invalid={state === "invalid" || undefined}
                  {...previewState(state)}
                />
              ) : row === "figure" ? (
                <Input
                  variant={row}
                  className="w-28"
                  aria-label="Plan"
                  defaultValue="60 000"
                  aria-invalid={state === "invalid" || undefined}
                  {...previewState(state)}
                />
              ) : (
                <InputGroup
                  className="w-44"
                  data-preview={state === "hover" ? "hover" : undefined}
                  data-disabled={state === "disabled" || undefined}
                >
                  <InputGroupAddon>
                    <IoSearch />
                  </InputGroupAddon>
                  <InputGroupInput
                    placeholder="Search"
                    aria-invalid={state === "invalid" || undefined}
                    disabled={state === "disabled" || undefined}
                    data-preview={state === "focus" ? "focus" : undefined}
                  />
                </InputGroup>
              )
            }
          />
        </Example>
        <div className="grid gap-4 lg:grid-cols-2">
          <Example title="Field" caption="Label, control, then a hint or an error.">
            <FieldGroup className="max-w-sm gap-5">
              <Field>
                <FieldLabel htmlFor="ds-token">ZenMoney token</FieldLabel>
                <ZenMoneyTokenInput id="ds-token" />
                <FieldDescription>Get a token at zerro.app/token</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ds-account-key">Account key</FieldLabel>
                <AccountKeyInput id="ds-account-key" />
                <FieldDescription>Nine groups of four characters.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ds-password">App password</FieldLabel>
                <PasswordInput id="ds-password" autoComplete="new-password" />
                <FieldDescription>Dots, until the eye shows it.</FieldDescription>
              </Field>
              <Field data-invalid>
                <FieldLabel htmlFor="ds-amount">Amount</FieldLabel>
                <Input id="ds-amount" inputMode="decimal" defaultValue="0" aria-invalid />
                <FieldError>Enter an amount above zero.</FieldError>
              </Field>
              <Field data-disabled>
                <FieldLabel htmlFor="ds-disabled">Disabled</FieldLabel>
                <Input id="ds-disabled" disabled placeholder="Not now" />
              </Field>
              <Field>
                <FieldLabel htmlFor="ds-comment">Comment</FieldLabel>
                <Textarea id="ds-comment" placeholder="Add a comment" />
              </Field>
            </FieldGroup>
          </Example>
          <Example title="Select, combobox, date and month" caption="Popups on surface-high.">
            <FieldGroup className="max-w-sm gap-5">
              <Field>
                <FieldLabel htmlFor="ds-account">Account</FieldLabel>
                <Select
                  items={accounts.map((a) => ({ value: a.value, label: a.label }))}
                  value={account}
                  onValueChange={(next: string | null) => setAccount(next)}
                >
                  <SelectTrigger id="ds-account" className="w-full">
                    <SelectValue />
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
              </Field>
              <Field>
                <FieldLabel htmlFor="ds-category">Category</FieldLabel>
                <Combobox items={categoryItems} itemToStringLabel={categoryLabel}>
                  <ComboboxInput
                    id="ds-category"
                    placeholder="Choose a category"
                    className="w-full"
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>No category by that name</ComboboxEmpty>
                    <ComboboxList>
                      {(value: string) => (
                        <ComboboxItem key={value} value={value}>
                          {categoryLabel(value)}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </Field>
              <Field>
                <FieldLabel htmlFor="ds-date">Date</FieldLabel>
                <DatePicker id="ds-date" value={date} onValueChange={setDate} />
              </Field>
              <Field>
                <FieldLabel>Month</FieldLabel>
                <MonthPicker month={month} onMonthChange={setMonth} className="w-fit" />
              </Field>
            </FieldGroup>
          </Example>
          <Example title="Checkbox and switch" caption="Checked controls take the logo gold.">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Checkbox id="ds-check" defaultChecked />
                <Label htmlFor="ds-check">Include transfers</Label>
              </div>
              <div className="flex items-center gap-3">
                <Checkbox id="ds-check-off" />
                <Label htmlFor="ds-check-off">Unchecked</Label>
              </div>
              <div className="flex items-center gap-3">
                <Checkbox id="ds-check-bad" aria-invalid />
                <Label htmlFor="ds-check-bad">Invalid</Label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="ds-switch" defaultChecked />
                <Label htmlFor="ds-switch">Single-key shortcuts</Label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="ds-switch-off" />
                <Label htmlFor="ds-switch-off">Off</Label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="ds-switch-disabled" disabled defaultChecked />
                <Label htmlFor="ds-switch-disabled">Disabled</Label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="ds-switch-sm" size="sm" defaultChecked />
                <Label htmlFor="ds-switch-sm">Small</Label>
              </div>
            </div>
          </Example>
          <Example title="Slider" caption="Tries a figure out; the chart beside it follows.">
            <div className="flex w-full max-w-72 flex-col gap-4">
              <Slider aria-label="Left each month" defaultValue={60} />
              <Slider aria-label="Disabled" defaultValue={30} disabled />
            </div>
          </Example>
          <Example title="Calendar" caption="Week starts on Monday; today on the raised fill.">
            <Calendar
              mode="single"
              selected={date}
              onSelect={(next) => next && setDate(next)}
              className="rounded-2xl"
              {...calendarOptions(locale)}
            />
          </Example>
        </div>
      </Section>

      <Section
        id="structure"
        title="Structure"
        description="Cards, tabs, folding groups and scroll areas."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Example title="Card" caption="16px corners, 24px padding, no border." stage="page">
            <Card className="w-full">
              <CardHeader>
                <CardTitle>Where it went</CardTitle>
                <CardAction className="text-muted-foreground">412 600 ₸</CardAction>
              </CardHeader>
              <CardContent className="text-muted-foreground">
                A card’s content starts on its title’s edge.
              </CardContent>
            </Card>
          </Example>
          <Example
            title="Card lines"
            caption="A form’s or a list’s lines in one card, a hairline between."
            stage="page"
          >
            <CardLines className="w-full">
              <Button variant="row" size="row">
                Account
                <span className="ml-auto text-muted-foreground">Kaspi Gold</span>
              </Button>
              <Button variant="row" size="row">
                Date
                <span className="ml-auto text-muted-foreground">Today</span>
              </Button>
            </CardLines>
          </Example>
          <Example title="Tabs" caption="A pill list; the chosen tab is a floating chip.">
            <Tabs defaultValue="expense">
              <TabsList>
                <TabsTrigger value="expense">Expense</TabsTrigger>
                <TabsTrigger value="income">Income</TabsTrigger>
                <TabsTrigger value="transfer">Transfer</TabsTrigger>
              </TabsList>
            </Tabs>
          </Example>
          <Example title="Collapsible">
            <Collapsible defaultOpen className="flex w-full flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="type-body font-semibold">Accounts</span>
                <CollapsibleTrigger
                  render={<Button variant="quiet" size="icon-sm" aria-label="Fold" />}
                >
                  <IoChevronDown />
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="text-muted-foreground">
                Kaspi Gold, Halyk, Cash
              </CollapsibleContent>
            </Collapsible>
          </Example>
          <Example
            title="Table and context menu"
            caption="A dense grid of figures; right-click a plan for its menu."
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Plan</TableHead>
                  <TableHead className="text-right">Actual</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Groceries</TableCell>
                  <TableCell className="text-right">
                    <ContextMenu>
                      <ContextMenuTrigger className="tabular-nums">60 000</ContextMenuTrigger>
                      <ContextMenuContent>
                        <ContextMenuItem>
                          <IoArrowForward />
                          Copy to next month
                        </ContextMenuItem>
                        <ContextMenuItem>
                          <IoArrowForward />
                          Copy to the end of the year
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">14 370</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Restaurants</TableCell>
                  <TableCell className="text-right tabular-nums">20 000</TableCell>
                  <TableCell className="text-right text-negative tabular-nums">35 330</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </Example>
          <Example title="Scroll area and separator">
            <ScrollArea className="h-32 w-full rounded-xl">
              <div className="flex flex-col">
                {payees.concat(payees).map((p, index) => (
                  <div key={index} className="flex flex-col">
                    <span className="py-2">{p.label}</span>
                    <Separator />
                  </div>
                ))}
              </div>
            </ScrollArea>
          </Example>
        </div>
      </Section>

      <Section
        id="feedback"
        title="Feedback"
        description="Every data region has a loading, empty and error state."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Example title="Alert" className="lg:col-span-2">
            <div className="flex w-full flex-col gap-3">
              <Alert>
                <IoWarning />
                <AlertTitle>Sync paused</AlertTitle>
                <AlertDescription>ZenMoney asked to slow down.</AlertDescription>
              </Alert>
              <Alert variant="destructive">
                <IoWarning />
                <AlertTitle>Could not load</AlertTitle>
                <AlertDescription>ZenMoney could not be reached.</AlertDescription>
                <AlertAction>
                  <Button variant="secondary" size="sm">
                    Try again
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          </Example>
          <Example title="Empty">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IoFileTray />
                </EmptyMedia>
                <EmptyTitle>No transactions in December</EmptyTitle>
                <EmptyDescription>Add one or pick another month.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button>
                  <IoAdd data-icon="inline-start" />
                  New transaction
                </Button>
              </EmptyContent>
            </Empty>
          </Example>
          <Example
            title="Loading"
            caption="Skeletons the size of the real rows; a spinner in a busy control."
          >
            <div className="flex w-full flex-col">
              <RowsSkeleton count={3} described />
              <div className="mt-3 flex items-center gap-3 text-muted-foreground">
                <Spinner /> Syncing
              </div>
            </div>
          </Example>
          <Example
            title="Progress"
            caption="A share of a whole, such as how much of a loan is paid."
          >
            <div className="flex w-full flex-col gap-4">
              <Progress value={55} aria-label="55% paid" />
              <Progress value={null} aria-label="Unknown share" />
            </div>
          </Example>
          <Example title="Toast">
            <Button
              variant="outline"
              onClick={() => toast.add({ title: "Copied", type: "success" })}
            >
              Show a toast
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.add({
                  title: "Could not save",
                  description: "ZenMoney did not take the change, so it was undone here.",
                  type: "error",
                })
              }
            >
              Show an error
            </Button>
          </Example>
        </div>
      </Section>

      <Section id="overlays" title="Overlays" description="Each opens from a real trigger.">
        <Example title="Dialog, alert dialog, sheet, popover, tooltip, menu">
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>Dialog</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Rename account</DialogTitle>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="ds-new">Name</FieldLabel>
                <Input id="ds-new" defaultValue="Wallet" />
              </Field>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
                <Button>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="destructive" />}>
              Delete…
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
                <AlertDialogDescription>
                  It is deleted in ZenMoney too and can’t be brought back.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Sheet>
            <SheetTrigger render={<Button variant="outline" />}>Sheet</SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>Accounts</SheetTitle>
              </SheetHeader>
            </SheetContent>
          </Sheet>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" />}>Popover</PopoverTrigger>
            <PopoverContent>Converted to KZT at the rates of 2 December 2026</PopoverContent>
          </Popover>
          <Tooltip>
            <TooltipTrigger render={<Button variant="outline" />}>Tooltip</TooltipTrigger>
            <TooltipContent>
              Command menu
              <KbdGroup>
                <Kbd>⌘</Kbd>
                <Kbd>K</Kbd>
              </KbdGroup>
            </TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon" aria-label="More" />}
            >
              <IoEllipsisHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  <IoCopy />
                  Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <IoPencil />
                  Edit
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem variant="destructive">
                  <IoTrash />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* a menu typed into, with a list of values ticked beside it */}
          <DropdownMenuFilter>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" />}>
                <IoFunnel data-icon="inline-start" />
                Filter
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-66">
                <DropdownMenuInput aria-label="Filter by" placeholder="Filter by…" />
                <DropdownMenuEmpty>Nothing found</DropdownMenuEmpty>
                <DropdownMenuList>
                  <DropdownMenuGroup>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>Category</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-56">
                        <DropdownMenuCheckboxItem variant="box" indeterminate>
                          Food
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem variant="box" defaultChecked>
                          Groceries
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem variant="box">
                          Restaurants
                        </DropdownMenuCheckboxItem>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem>Period</DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem defaultChecked>Refunds</DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem>Has a receipt</DropdownMenuCheckboxItem>
                  </DropdownMenuGroup>
                </DropdownMenuList>
              </DropdownMenuContent>
            </DropdownMenu>
          </DropdownMenuFilter>
          <ContextMenu>
            <ContextMenuTrigger className="rounded-2xl border border-dashed px-4 py-3 text-muted-foreground">
              Right-click here
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem>
                <IoCopy />
                Duplicate
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem variant="destructive">
                <IoTrash />
                Delete
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        </Example>
        <Example title="Command" caption="The ⌘K menu, inline.">
          <Command className="max-w-md" value={command} onValueChange={setCommand}>
            <CommandInput placeholder="Go to, run or switch…" />
            <CommandList>
              <CommandEmpty>Nothing matches</CommandEmpty>
              <CommandGroup heading="Go to">
                <CommandItem value="overview">
                  Overview
                  <CommandShortcut>
                    <KbdGroup>
                      <Kbd>⌥</Kbd>
                      <Kbd>1</Kbd>
                    </KbdGroup>
                  </CommandShortcut>
                </CommandItem>
                <CommandItem value="transactions">
                  Transactions
                  <CommandShortcut>
                    <KbdGroup>
                      <Kbd>⌥</Kbd>
                      <Kbd>2</Kbd>
                    </KbdGroup>
                  </CommandShortcut>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </Example>
      </Section>
    </>
  );
}
