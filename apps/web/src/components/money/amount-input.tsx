import { cn } from "cn";

// The transaction editor's amount (DESIGN.md, Editor): one large figure, centred, that accepts math.
// Set like the display number of a screen. A currency other than the main one has its code after it,
// the same size so they read as one amount. It has no sign and no money colour: the editor's kind says which way the money
// goes, and the figure stays the same as the kind changes.
//
// On a touch screen the caret alone shows the focus, and the message under it an error, with no ring
// round it: the keypad under the form types in it. A phone has it larger, and smaller again as it gets longer.
//
//   <AmountInput currency="KZT" value={text} onChange={…} />

function AmountInput({
  currency,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> & {
  /** The currency's code, such as USD, or a control that shows and changes it; left out for the main currency. */
  currency?: React.ReactNode;
}) {
  const typed = String(props.value ?? props.defaultValue ?? "").length || 1;
  // read by `type-typed`
  const style: React.CSSProperties & Record<"--chars", number> = { "--chars": typed };
  return (
    <div
      data-slot="amount-input"
      className={cn(
        "flex max-w-full items-center justify-center gap-2 rounded-2xl px-3 ring-2 ring-transparent transition-colors duration-100 pointer-fine:focus-within:ring-ring pointer-fine:has-aria-invalid:ring-destructive",
        className,
      )}
      style={style}
    >
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        // as wide as its text where `field-sizing` is not supported yet (Safari before 26)
        size={typed}
        // a line tall, always: Chrome gives a placeholder a taller line than the text, and the
        // form below would move at the first digit
        className="h-[1lh] max-w-full min-w-[1ch] bg-transparent tabular-nums outline-none [field-sizing:content] placeholder:text-faint type-display text-foreground max-sm:type-typed"
        {...props}
      />
      {currency && (
        <span className="shrink-0 type-display text-muted-foreground max-sm:type-typed">
          {currency}
        </span>
      )}
    </div>
  );
}

export { AmountInput };
