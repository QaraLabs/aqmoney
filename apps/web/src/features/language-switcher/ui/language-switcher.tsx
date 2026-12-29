import { useSelector } from "@tanstack/react-store";
import { IoEarth } from "react-icons/io5";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { changeLocale, localeAtom } from "@aqmoney/core/lib/locale.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { locales } from "@aqmoney/core/shared/i18n/runtime.js";

// Each language is named in itself, so a reader can find theirs in any locale.
const languageName = (locale: (typeof locales)[number]) => m.language_name({}, { locale });

// `segmented` is a labelled row for Settings; `menu` is a compact select for a footer, named by
// its label for screen readers.
export function LanguageSwitcher({
  variant = "segmented",
  className,
}: {
  variant?: "segmented" | "menu";
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const titleId = useId();

  if (variant === "menu") {
    const items = locales.map((option) => ({ value: option, label: languageName(option) }));
    return (
      <Select
        items={items}
        value={locale}
        onValueChange={(next: (typeof locales)[number] | null) => next && changeLocale(next)}
      >
        <SelectTrigger
          variant="quiet"
          size="sm"
          aria-label={m.language_label()}
          className={className}
        >
          <IoEarth />
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start">
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} lang={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    );
  }

  return (
    <Field orientation="horizontal" className={className}>
      <FieldTitle id={titleId}>{m.language_label()}</FieldTitle>
      <SegmentedControl
        aria-labelledby={titleId}
        value={locale}
        values={locales}
        onValueChange={changeLocale}
      >
        {locales.map((option) => (
          <ToggleGroupItem key={option} value={option} lang={option}>
            {languageName(option)}
          </ToggleGroupItem>
        ))}
      </SegmentedControl>
    </Field>
  );
}
