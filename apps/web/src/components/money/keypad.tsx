import { BackspaceIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import { useRef } from "react";

import { Button } from "#/components/ui/button.tsx";
import { OPERATORS, pressKey, type KeypadKey } from "#/lib/keypad.ts";
import { m } from "#/shared/i18n/messages.js";

// The keypad of an amount on a touch screen (DESIGN.md, Editor), in place of the system's: that one
// covers the form it fills in, and has no arithmetic. It is part of the layout, so nothing is ever
// under it. The field it types in takes `inputMode="none"`, which keeps the caret, the selection
// and a hardware keyboard, and only leaves the system's keypad closed.
//
//   <Keypad decimalMark="," onKey={(key) => typeKey(input, key)} />

/** How long Delete is held before it clears the whole amount. */
const HOLD = 500;

const ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
] as const;

function Keypad({
  decimalMark,
  onKey,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  decimalMark: string;
  onKey: (key: KeypadKey) => void;
}) {
  const holding = useRef<ReturnType<typeof setTimeout>>(undefined);
  const release = () => clearTimeout(holding.current);
  const operator = (index: number) => {
    const sign = OPERATORS[index];
    return (
      <Key tone="operator" onPress={() => onKey({ type: "operator", operator: sign })}>
        {sign}
      </Key>
    );
  };
  return (
    <div
      data-slot="keypad"
      role="group"
      aria-label={m.keypad_label()}
      className={cn("grid touch-manipulation grid-cols-4 gap-1.5", className)}
      {...props}
    >
      {ROWS.map((row, index) => (
        <div key={row[0]} className="contents">
          {row.map((digit) => (
            <Key key={digit} onPress={() => onKey({ type: "digit", digit })}>
              {digit}
            </Key>
          ))}
          {operator(index)}
        </div>
      ))}
      <Key onPress={() => onKey({ type: "decimal", mark: decimalMark })}>{decimalMark}</Key>
      <Key onPress={() => onKey({ type: "digit", digit: "0" })}>0</Key>
      <Key
        aria-label={m.keypad_delete()}
        onPress={() => {
          onKey({ type: "back" });
          release();
          holding.current = setTimeout(() => onKey({ type: "clear" }), HOLD);
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
      >
        <BackspaceIcon />
      </Key>
      {operator(3)}
    </div>
  );
}

// A key acts when it is touched, not when it is let go, so two thumbs typing over each other lose
// nothing. The field keeps the focus. A press with no pointer (a screen reader's) comes as a click.
function Key({
  tone = "digit",
  onPress,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "onPointerDown"> & {
  tone?: "digit" | "operator";
  onPress: () => void;
}) {
  return (
    <Button
      type="button"
      variant={tone === "operator" ? "outline" : "secondary"}
      size="key"
      tabIndex={-1}
      onPointerDown={(event) => {
        event.preventDefault();
        onPress();
      }}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail === 0) onPress();
      }}
      {...props}
    />
  );
}

/** Types a key into an amount's field: at its caret, or at its end when it does not have the focus. */
function typeKey(input: HTMLInputElement, key: KeypadKey) {
  const { value } = input;
  const focused = document.activeElement === input;
  const start = focused ? (input.selectionStart ?? value.length) : value.length;
  const end = focused ? (input.selectionEnd ?? value.length) : value.length;
  const next = pressKey(value, start, end, key);
  if (!focused) input.focus({ preventScroll: true });
  if (next.text !== value) {
    input.setRangeText(next.text, 0, value.length, "end");
    // the field's own onChange hears it, as it hears the system's keypad
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  input.setSelectionRange(next.caret, next.caret);
}

export { Keypad, typeKey };
