import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// The transaction editor's amount (DESIGN.md, Editor): one large figure, centred, that accepts math.
// Set like the display number of a screen, with the sign of what the money does before it and the
// currency's code after it, the same size so they read as one amount. The sign comes from the
// editor's kind, not from the text: what is typed is always the plain amount.
//
// On a touch screen the caret alone shows the focus: the keypad under the form types in it.
//
//   <AmountInput sign="+" tone="income" currency="KZT" value={text} onChange={…} />

const amountInputVariants = cva("type-display", {
  variants: {
    // the money colours of DESIGN.md, Amounts: income green, a debt blue, an expense plain ink
    tone: {
      plain: "text-foreground",
      income: "text-income",
      transfer: "text-transfer",
    },
  },
  defaultVariants: { tone: "plain" },
});

function AmountInput({
  currency,
  sign,
  tone,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> &
  VariantProps<typeof amountInputVariants> & {
    /** The currency's code, such as KZT or USDT, or a control that shows and changes it. */
    currency: React.ReactNode;
    /** '+', '−' (U+2212), or nothing. */
    sign?: string;
  }) {
  return (
    <div
      data-slot="amount-input"
      className={cn(
        "flex max-w-full items-baseline justify-center gap-2 rounded-2xl px-3 ring-2 ring-transparent transition-colors duration-100 pointer-fine:focus-within:ring-ring has-aria-invalid:ring-destructive",
        className,
      )}
    >
      {sign && (
        <span aria-hidden className={cn("shrink-0", amountInputVariants({ tone }))}>
          {sign}
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        // as wide as its text where `field-sizing` is not supported yet (Safari before 26)
        size={String(props.value ?? props.defaultValue ?? "").length || 1}
        className={cn(
          "max-w-full min-w-[1ch] bg-transparent tabular-nums outline-none [field-sizing:content] placeholder:text-faint",
          amountInputVariants({ tone }),
        )}
        {...props}
      />
      <span className="shrink-0 type-display text-muted-foreground">{currency}</span>
    </div>
  );
}

export { AmountInput };
