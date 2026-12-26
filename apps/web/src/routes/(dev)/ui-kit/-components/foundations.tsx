import {
  ArrowsLeftRightIcon,
  GearSixIcon,
  HouseIcon,
  PiggyBankIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import { money } from "#/lib/money.ts";

import { KZT } from "./fixtures.ts";
import { ColorPair, Example, Section, Swatch } from "./showcase.tsx";

const pairs = [
  ["Page", "background", "on-surface"],
  ["Surface", "surface", "on-surface"],
  ["Raised", "surface-raised", "on-surface"],
  ["Popover, dialog", "popover", "popover-foreground"],
  ["Selected", "selected", "on-surface"],
  ["Primary", "primary", "on-primary"],
  ["Brand (switch, checkbox)", "brand", "on-brand"],
  ["Secondary text", "surface", "on-surface-variant"],
  ["Faint text (axes, placeholders)", "surface", "on-surface-faint"],
  ["Field border on surface", "surface", "outline-strong"],
  ["Field border in a dialog", "popover", "outline-strong"],
  ["Income", "surface", "income"],
  ["Negative", "surface", "negative"],
  ["Savings", "surface", "savings"],
  ["Transfer", "surface", "transfer"],
  ["Focus ring", "surface", "brand"],
] as const;

const palette = [
  ["background", "The window: the sidebar, the space around panels (bg-background)"],
  ["surface", "The panel a screen sits on, and a pane (bg-surface, bg-card)"],
  ["surface-raised", "The open page in the sidebar, chips, switch tracks (bg-muted)"],
  ["surface-high", "Popovers, menus, dialogs (bg-popover)"],
  ["selected", "The chosen row, segment or toggle (bg-selected)"],
  ["wash", "Hover and the highlighted menu row (bg-accent)"],
  ["outline", "A chart's grid, a table's rows, menus (border-border)"],
  ["outline-strong", "Field and outline-button borders (border-input)"],
  ["on-surface", "Text, expenses, primary buttons (text-foreground)"],
  ["on-surface-variant", "Secondary text (text-muted-foreground)"],
  ["on-surface-faint", "Disabled text, placeholders, axes (text-faint)"],
  ["brand", "Logo gold: focus, text selection, checked controls"],
  ["income", "Money earned (text-income)"],
  ["negative", "Negative balance, overspend, destructive (text-negative)"],
  ["savings", "Taken out of savings; the Savings line (text-savings)"],
  ["transfer", "Between own accounts, into savings too (text-transfer)"],
  ["scrim", "Behind dialogs and sheets (bg-scrim)"],
  ["chart-1", "Series 1: on-surface at 80%"],
  ["chart-2", "Series 2: 55%"],
  ["chart-3", "Series 3: 35%"],
  ["chart-4", "Series 4: 20%"],
] as const;

const typeStyles = [
  ["type-display", "40 / 44, 500, −3%", "The one headline number of a screen", "8 519 200 ₸"],
  [
    "type-page",
    "24 to 32 / 1.25, 500, −3.5%",
    "The screen's title, often its month",
    "Декабрь · December",
  ],
  [
    "type-headline",
    "26 / 32, 500, −3.5%; 20px on a phone",
    "The figures a screen opens with",
    "Накопления · Savings",
  ],
  ["type-title", "16 / 24, 500, −1.5%", "Section and dialog titles", "Предстоит · Coming up"],
  [
    "type-body",
    "15 / 22, 400",
    "Rows, forms, controls, most text",
    "Остаток на счёте и операции за месяц",
  ],
  ["type-label", "13 / 18, 500", "Second lines, column heads, chips, axes", "Магнум · Kaspi Gold"],
] as const;

const radii = [
  ["rounded-md", "4px", "Key caps, the checkbox"],
  ["rounded-xl", "6px", "Rows, menu items"],
  ["rounded-2xl", "8px", "Popovers, menus, toasts"],
  ["rounded-4xl", "6px", "Buttons, fields, chips, badges, dialogs"],
  ["rounded-panel", "12px", "The screen's panel, a pane"],
] as const;

const sizes = [
  ["h-row", "48px", "A list row with a 24px icon"],
  ["h-row-compact", "40px", "A ranked row with a 20px icon"],
  ["size-chip", "24px", "The icon's slot in a row"],
  ["size-chip-sm", "20px", "The icon's slot in a compact row"],
  ["h-10", "40px", "Buttons, fields, selects, tabs (default control)"],
  ["h-9", "36px", "Small controls: chips, toolbars, the month picker"],
  ["size-12", "48px", "Rail buttons, 24px icons"],
  ["w-sidebar", "272px", "The sidebar with accounts"],
  ["w-rail", "72px", "The rail of icons"],
  ["w-panel", "340px", "The accounts sheet"],
  ["w-pane", "420px", "The detail pane"],
  ["w-sheet", "520px", "The transaction editor's sheet"],
] as const;

const spacing = [
  ["gap-2 · 8px", "Inside a control, between a chip's parts"],
  ["gap-4 · 16px", "From a section's title to its content"],
  ["gap-10 · 40px", "Between sections, and the panel's gutter; 16px on a phone"],
  ["gap-12 · 48px", "Between columns"],
] as const;

export function Foundations() {
  return (
    <>
      <Section
        id="color"
        title="Colour"
        description="Roles, not palettes. Every pair is measured live in the current theme; switch it above."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pairs.map(([name, background, foreground]) => (
            <ColorPair key={name} name={name} background={background} foreground={foreground} />
          ))}
        </div>
        <div className="grid gap-4 rounded-2xl bg-surface p-6 sm:grid-cols-2 lg:grid-cols-3">
          {palette.map(([token, use]) => (
            <Swatch key={token} token={token} use={use} />
          ))}
        </div>
      </Section>

      <Section
        id="type"
        title="Type"
        description="Inter for everything, with tabular numerals on amounts. Six styles; a primitive's text-sm is body and text-xs is label."
      >
        <div className="flex flex-col rounded-2xl bg-surface p-6">
          {typeStyles.map(([token, spec, use, specimen]) => (
            <div
              key={token}
              className="grid gap-x-6 gap-y-1 border-b border-border py-4 first:pt-0 last:border-0 last:pb-0 md:grid-cols-[10rem_11rem_1fr]"
            >
              <span className="font-mono type-label font-normal">{token}</span>
              <span className="type-label font-normal text-muted-foreground">
                {spec}
                <br />
                {use}
              </span>
              <span className={cn(token, "truncate")}>{specimen}</span>
            </div>
          ))}
        </div>
        <p className="max-w-prose">
          Body text runs at 15px on 22px lines. Amounts set like{" "}
          <Amount value={money(623362.47, KZT)} currency={{ shortTitle: "KZT" }} /> keep their
          digits in columns, and a whole amount such as{" "}
          <Amount value={money(37300, KZT)} currency={{ shortTitle: "KZT" }} /> shows no minor
          units. Tenge, Cyrillic and Kazakh letters (Ә Ғ Қ Ң Ө Ұ Ү Һ І) come from Inter itself.
        </p>
      </Section>

      <Section
        id="shape"
        title="Shape, size and space"
        description="The maia style with the preset's small radius: controls 6px, floating layers 8px, and 12px on the panel alone."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {radii.map(([token, value, use]) => (
            <div key={token} className="flex flex-col gap-2">
              <div className={cn("h-16 bg-selected", token)} />
              <span className="font-mono type-label font-normal">
                {token} · {value}
              </span>
              <span className="type-label font-normal text-muted-foreground">{use}</span>
            </div>
          ))}
        </div>
        <div className="grid gap-x-8 gap-y-3 rounded-2xl bg-surface p-6 md:grid-cols-2">
          {sizes.map(([token, value, use]) => (
            <div key={token} className="flex items-baseline gap-3">
              <span className="w-28 shrink-0 font-mono type-label font-normal">{token}</span>
              <span className="w-14 shrink-0 type-label tabular-nums">{value}</span>
              <span className="type-label font-normal text-muted-foreground">{use}</span>
            </div>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {spacing.map(([token, use]) => (
            <div key={token} className="flex items-center gap-3">
              <span className="w-32 shrink-0 font-mono type-label font-normal">{token}</span>
              <span className="type-label font-normal text-muted-foreground">{use}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="elevation"
        title="Elevation, icons and motion"
        description="One soft panel on the window, and nothing boxed inside it. Only floating layers take a shadow."
      >
        <div className="grid gap-4 md:grid-cols-4">
          <Example title="Window" caption="background: the sidebar's ground" stage="page">
            <span className="text-muted-foreground">The canvas</span>
          </Example>
          <Example title="Panel" caption="surface, 12px corners" stage="page">
            <div className="h-20 w-full rounded-panel bg-surface" />
          </Example>
          <Example title="Raised" caption="chips, switch tracks, skeletons" stage="page">
            <div className="h-20 w-full rounded-2xl bg-surface-raised" />
          </Example>
          <Example title="Floating" caption="popovers, menus, dialogs: shadow-2xl" stage="page">
            <div className="h-20 w-full rounded-2xl bg-popover shadow-2xl" />
          </Example>
        </div>
        <Example
          title="Phosphor icons"
          caption="Regular at 18 to 24px; filled for a movement and the open page."
        >
          {[SquaresFourIcon, ArrowsLeftRightIcon, PiggyBankIcon, HouseIcon, GearSixIcon].map(
            (Icon, index) => (
              <span key={index} className="flex items-center gap-2">
                <Icon className="size-[18px]" />
                <Icon className="size-6 text-muted-foreground" />
                <Icon className="size-6" weight="fill" />
              </span>
            ),
          )}
        </Example>
        <Example
          title="Motion"
          caption="The preset's own transitions: popovers fade and zoom in 100ms, sheets slide in 200ms, colour changes in 100 to 150ms. Amounts never animate. Reduced motion is respected by the animation utilities."
        >
          <span className="text-muted-foreground">No springs, no gliding highlights.</span>
        </Example>
      </Section>
    </>
  );
}
