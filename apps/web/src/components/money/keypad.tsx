import { IoBackspace, IoChevronDown } from "react-icons/io5";
import { cn } from "cn";
import { useRef } from "react";

import { Button } from "#/components/ui/button.tsx";
import { OPERATORS, pressKey } from "@aqmoney/core/lib/keypad.ts";
import type { KeypadKey } from "@aqmoney/core/lib/keypad.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The keypad of an amount on a touch screen (DESIGN.md, Editor), in place of the system's: that one
// covers the form it fills in, and has no arithmetic. It is part of the layout, so nothing is ever
// under it: edge to edge at the form's end, its arithmetic in a row over the digits, with "=" and
// a key that hides it. The field it types in takes `inputMode="none"`, which keeps the caret, the selection
// and a hardware keyboard, and only leaves the system's keypad closed.
//
//   <Keypad decimalMark="," onKey={(key) => typeKey(input, key)} … />

/** How long Delete is held before it clears the whole amount. */
const HOLD = 500;

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function Keypad({
  decimalMark,
  onKey,
  onEquals,
  onHide,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  decimalMark: string;
  onKey: (key: KeypadKey) => void;
  /** Takes the result of the sum as the amount. */
  onEquals: () => void;
  onHide: () => void;
}) {
  const holding = useRef<ReturnType<typeof setTimeout>>(undefined);
  const release = () => clearTimeout(holding.current);
  return (
    <div
      data-slot="keypad"
      role="group"
      aria-label={m.keypad_label()}
      className={cn("shrink-0 touch-manipulation bg-muted", className)}
      {...props}
    >
      <div className="grid grid-cols-6">
        {OPERATORS.map((operator) => (
          <Key
            key={operator}
            variant="operator"
            onPress={() => onKey({ type: "operator", operator })}
          >
            {operator}
          </Key>
        ))}
        <Key variant="operator" onPress={onEquals}>
          =
        </Key>
        <Key variant="operator" aria-label={m.keypad_hide()} onPress={onHide}>
          <IoChevronDown />
        </Key>
      </div>
      <div className="grid grid-cols-3 gap-px bg-border">
        {DIGITS.map((digit) => (
          <Key key={digit} onPress={() => onKey({ type: "digit", digit })}>
            {digit}
          </Key>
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
          <IoBackspace />
        </Key>
      </div>
    </div>
  );
}

// A key acts when it is touched, not when it is let go, so two thumbs typing over each other lose
// nothing. The field keeps the focus. A press with no pointer (a screen reader's) comes as a click.
function Key({
  variant = "key",
  onPress,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "onPointerDown" | "variant"> & {
  variant?: "key" | "operator";
  onPress: () => void;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      size="key"
      tabIndex={-1}
      onPointerDown={(event) => {
        event.preventDefault();
        onPress();
      }}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail === 0) {
          onPress();
        }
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
  if (!focused) {
    input.focus({ preventScroll: true });
  }
  if (next.text !== value) {
    replaceText(input, next.text);
  }
  input.setSelectionRange(next.caret, next.caret);
}

/** Puts `text` in the field; its own onChange hears it, as it hears the system's keypad. */
function replaceText(input: HTMLInputElement, text: string) {
  input.setRangeText(text, 0, input.value.length, "end");
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export { Keypad, replaceText, typeKey };
