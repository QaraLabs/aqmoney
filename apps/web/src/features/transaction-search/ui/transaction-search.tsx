import { IoSearch } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { cn } from "cn";
import { useRef, useState } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The transaction search (DESIGN.md, Transaction search): free words and amounts, matched by
// `matchesSearch`. The query is the caller's (the `q` search param); this field only edits it.
// Narrowing by a field is a filter, not typed here. `/` focuses the field; Esc clears it, then
// leaves it. It is a whole field at rest, so it is found without knowing its icon, and shows its key
// while it is empty.

export function TransactionSearch({
  value,
  onChange,
  autoFocus = false,
  className,
}: {
  value: string;
  onChange: (query: string) => void;
  /** Where a tap brings the field out to be typed in at once. */
  autoFocus?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const caps = useShortcutCaps();
  // While it is typed in the field keeps its own text: the caller's follows a moment later, through
  // the URL, and writing that back would drop the letters typed since.
  const [typed, setTyped] = useState<{ text: string; sent: ReadonlyArray<string> } | null>(null);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    // it caught up, or it was changed elsewhere (Back, Clear search)
    if (typed && (value === typed.text || !typed.sent.includes(value))) {
      setTyped(null);
    }
  }
  const text = typed?.text ?? value;
  const change = (next: string) => {
    setTyped({ text: next, sent: [...(typed?.sent ?? []), next] });
    onChange(next);
  };
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  return (
    <search className={cn("@container min-w-0", className)}>
      <InputGroup variant="header">
        <InputGroupAddon>
          <IoSearch />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          autoFocus={autoFocus}
          type="search"
          value={text}
          onChange={(event) => change(event.target.value)}
          onBlur={() => setTyped(null)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              return;
            }
            if (text) {
              event.preventDefault();
              change("");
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
        {text === "" && (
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
