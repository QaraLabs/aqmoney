import { IoSearch } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { cn } from "cn";
import { useRef } from "react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The transaction search (DESIGN.md, Transaction search): free words and amounts, matched by
// `matchesSearch`. The query is the caller's (the `q` search param); this field only edits it.
// Narrowing by a field is a filter, not typed here. `/` focuses the field; Esc clears it, then
// leaves it. At rest it is its icon alone, one control wide; it opens while it has focus or a query.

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
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  return (
    <search
      className={cn(
        "w-control shrink-0 transition-[width] duration-150 ease-out focus-within:w-44 has-[input:not(:placeholder-shown)]:w-44 sm:focus-within:w-64 sm:has-[input:not(:placeholder-shown)]:w-64 motion-reduce:transition-none",
        className,
      )}
    >
      <InputGroup className="w-full overflow-hidden not-focus-within:not-has-[input:not(:placeholder-shown)]:border-transparent not-focus-within:not-has-[input:not(:placeholder-shown)]:bg-transparent">
        <InputGroupAddon>
          {/* as large as the icons beside it */}
          <IoSearch className="-ml-px size-4.5" />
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
        />
      </InputGroup>
    </search>
  );
}
