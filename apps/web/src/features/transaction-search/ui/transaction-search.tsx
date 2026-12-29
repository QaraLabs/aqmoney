import { IoSearch } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { cn } from "cn";
import { useRef } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The transaction search (DESIGN.md, Transaction search): free words and amounts, matched by
// `matchesSearch`. The query is the caller's (the `q` search param); this field only edits it.
// Narrowing by a field is a filter, not typed here. `/` focuses the field; Esc clears it, then
// leaves it. It is a whole field at rest, so it is found without knowing its icon, and shows its key
// while it is empty.

export function TransactionSearch({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (query: string) => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const caps = useShortcutCaps();
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  return (
    <search className={cn("@container min-w-0", className)}>
      <InputGroup>
        <InputGroupAddon>
          <IoSearch />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              return;
            }
            if (value) {
              event.preventDefault();
              onChange("");
            } else {
              event.currentTarget.blur();
            }
          }}
          aria-label={m.tx_search_label()}
          placeholder={m.tx_search_placeholder()}
          autoComplete="off"
          spellCheck={false}
          className="text-ellipsis"
        />
        {value === "" && (
          <InputGroupAddon
            align="inline-end"
            className="group-focus-within/input-group:hidden @max-[12rem]:hidden"
          >
            <ShortcutKeys keys={caps(shortcuts.search)} />
          </InputGroupAddon>
        )}
      </InputGroup>
    </search>
  );
}
