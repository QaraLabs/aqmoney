import { useSelector } from "@tanstack/react-store";
import { IoDesktop, IoMoon, IoSunny } from "react-icons/io5";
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
import { changeTheme, themeAtom, themePreferences } from "@aqmoney/core/lib/theme.ts";
import type { ThemePreference } from "@aqmoney/core/lib/theme.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const icons = { system: IoDesktop, dark: IoMoon, light: IoSunny } as const;
const names = {
  system: () => m.theme_system(),
  dark: () => m.theme_dark(),
  light: () => m.theme_light(),
} as const;

// `segmented` is a labelled row for Settings; on a phone the switch takes a full row under its
// label, and its segments drop their icons so the three names fit at 320px in Russian. `menu` is a
// compact select for a footer, named by its label for screen readers.
export function ThemeSwitcher({
  variant = "segmented",
  className,
}: {
  variant?: "segmented" | "menu";
  className?: string;
}) {
  const theme = useSelector(themeAtom);
  const titleId = useId();

  if (variant === "menu") {
    return (
      <Select
        value={theme}
        onValueChange={(next: ThemePreference | null) => next && changeTheme(next)}
      >
        <SelectTrigger variant="quiet" size="sm" aria-label={m.theme_label()} className={className}>
          <SelectValue>{(value: ThemePreference) => <ThemeName preference={value} />}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="end">
          <SelectGroup>
            {themePreferences.map((preference) => (
              <SelectItem key={preference} value={preference}>
                <ThemeName preference={preference} />
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    );
  }

  return (
    <Field orientation="horizontal" className={className}>
      <FieldTitle id={titleId}>{m.theme_label()}</FieldTitle>
      <SegmentedControl
        aria-labelledby={titleId}
        value={theme}
        values={themePreferences}
        onValueChange={changeTheme}
        className="max-sm:w-full"
      >
        {themePreferences.map((preference) => {
          const Icon = icons[preference];
          return (
            <ToggleGroupItem key={preference} value={preference}>
              <Icon data-icon="inline-start" className="max-sm:hidden" />
              {names[preference]()}
            </ToggleGroupItem>
          );
        })}
      </SegmentedControl>
    </Field>
  );
}

function ThemeName({ preference }: { preference: ThemePreference }) {
  const Icon = icons[preference];
  return (
    <>
      <Icon />
      {names[preference]()}
    </>
  );
}
