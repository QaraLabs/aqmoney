import { useSelector } from "@tanstack/react-store";

import { labs, setLab } from "@aqmoney/core/lib/device-preferences.ts";
import { Toggle } from "#/components/ui/toggle.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";

import { Foundations } from "./foundations.tsx";
import { Primitives } from "./primitives.tsx";
import { Product } from "./product.tsx";

// The design system page: DESIGN.md rendered with the real components, for whoever builds a
// screen. A developer reference, so its own copy is English only and stays out of the message
// files; the switchers and the components keep their translated strings.

const sections = [
  ["color", "Colour"],
  ["type", "Type"],
  ["shape", "Shape"],
  ["elevation", "Elevation"],
  ["actions", "Actions"],
  ["inputs", "Inputs"],
  ["structure", "Structure"],
  ["feedback", "Feedback"],
  ["overlays", "Overlays"],
  ["amounts", "Amounts"],
  ["rows", "Rows"],
  ["product-controls", "Product controls"],
  ["editing", "Editing a list"],
  ["charts", "Charts"],
  ["rules", "Do and don't"],
  ["screen", "Screen"],
] as const;

export function UiKitPage() {
  const glass = useSelector(labs.atom, (on) => on.includes("glass"));
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-14 px-4 pt-10 pb-24">
      <header className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="type-display">AqMoney design system</h1>
          <p className="max-w-prose text-muted-foreground">
            DESIGN.md rendered with the kit: shadcn/ui in the maia style on Base UI, Inter and
            Ionicons, themed with AqMoney’s tokens. Tokens live in styles.css, primitives in
            components/ui, product components in components.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <div className="w-auto">
            <ThemeSwitcher />
          </div>
          <div className="w-auto">
            <LanguageSwitcher />
          </div>
          <Toggle
            variant="chip"
            pressed={glass}
            onPressedChange={(on) => setLab("glass", on)}
            aria-label="Glass look"
          >
            Glass
          </Toggle>
          {/* The connect screen footer's presentation of the same two switches. */}
          <div className="flex items-center gap-2">
            <LanguageSwitcher variant="menu" />
            <ThemeSwitcher variant="menu" />
          </div>
        </div>
        <nav aria-label="Sections" className="flex flex-wrap gap-x-5 gap-y-2">
          {sections.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <Foundations />
      <Primitives />
      <Product />
    </div>
  );
}
