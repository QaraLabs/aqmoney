import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The transaction search (DESIGN.md, Transaction search): free words and amounts, matched by
// `matchesSearch`. The query is the caller's (the `q` search param); this field only edits it.
// Narrowing by a field is a filter, not typed here. `/` focuses the field; Esc clears it, then
// leaves it.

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
  const searchCaps = caps(shortcuts.search);
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  return (
    <search className={className}>
      <InputGroup className="w-full">
        <InputGroupAddon>
          <MagnifyingGlassIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            if (value) {
              event.preventDefault();
              onChange("");
            } else event.currentTarget.blur();
          }}
          aria-label={m.tx_search_label()}
          placeholder={m.tx_search_placeholder()}
          autoComplete="off"
          spellCheck={false}
        />
        {searchCaps && (
          <InputGroupAddon align="inline-end">
            <ShortcutKeys keys={searchCaps} />
          </InputGroupAddon>
        )}
      </InputGroup>
    </search>
  );
}
