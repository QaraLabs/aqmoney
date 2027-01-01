import type { IconBaseProps } from "react-icons";

// The few filled glyphs Ionicons has no drawing of, on the same solid shapes and sized the same way
// (`1em` until a class says otherwise). The paths are Phosphor's fill weight (MIT), except where it says so.

function Glyph({ size = "1em", title: _, ...props }: IconBaseProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="currentColor"
      {...props}
    />
  );
}

/** Transactions and transfers. Ionicons draws its swap as a thin line, so this one is our own. */
export function SwapIcon(props: IconBaseProps) {
  return (
    <Glyph {...props}>
      <path d="M36,76H148V44a12,12,0,0,1,19.7-9.2l53,44a12,12,0,0,1,0,18.4l-53,44A12,12,0,0,1,148,132V100H36a12,12,0,0,1,0-24ZM220,156H108V124a12,12,0,0,0-19.7-9.2l-53,44a12,12,0,0,0,0,18.4l53,44A12,12,0,0,0,108,212V180H220a12,12,0,0,0,0-24Z" />
    </Glyph>
  );
}

/** Savings, wherever it is named. */
export function PiggyBankIcon(props: IconBaseProps) {
  return (
    <Glyph {...props}>
      <path d="M226,88.08c-.4-1-.82-2-1.25-3a87.93,87.93,0,0,0-30.17-37H216a8,8,0,0,0,0-16H112a88.12,88.12,0,0,0-87.72,81A32,32,0,0,0,0,144a8,8,0,0,0,16,0,16,16,0,0,1,8.57-14.16A87.69,87.69,0,0,0,46,178.22l12.56,35.16A16,16,0,0,0,73.64,224H86.36a16,16,0,0,0,15.07-10.62l1.92-5.38h57.3l1.92,5.38A16,16,0,0,0,177.64,224h12.72a16,16,0,0,0,15.07-10.62L221.64,168H224a24,24,0,0,0,24-24V112A24,24,0,0,0,226,88.08ZM152,72H112a8,8,0,0,1,0-16h40a8,8,0,0,1,0,16Zm28,56a12,12,0,1,1,12-12A12,12,0,0,1,180,128Z" />
    </Glyph>
  );
}

/** Money lent and borrowed: debts and loans. */
export function HandCoinsIcon(props: IconBaseProps) {
  return (
    <Glyph {...props}>
      <path d="M128.09,57.38a36,36,0,0,1,55.17-27.82,4,4,0,0,1-.56,7A52.06,52.06,0,0,0,152,84c0,1.17,0,2.34.12,3.49a4,4,0,0,1-6,3.76A36,36,0,0,1,128.09,57.38ZM240,160.61a24.47,24.47,0,0,1-13.6,22l-.44.2-38.83,16.54a6.94,6.94,0,0,1-1.19.4l-64,16A7.93,7.93,0,0,1,120,216H16A16,16,0,0,1,0,200V160a16,16,0,0,1,16-16H44.69l22.62-22.63A31.82,31.82,0,0,1,89.94,112H140a28,28,0,0,1,27.25,34.45l41.84-9.62A24.61,24.61,0,0,1,240,160.61Zm-16,0a8.61,8.61,0,0,0-10.87-8.3l-.31.08-67,15.41a8.32,8.32,0,0,1-1.79.2H112a8,8,0,0,1,0-16h28a12,12,0,0,0,0-24H89.94a15.86,15.86,0,0,0-11.31,4.69L56,155.31V200h63l62.43-15.61,38-16.18A8.56,8.56,0,0,0,224,160.61ZM168,84a36,36,0,1,0,36-36A36,36,0,0,0,168,84Z" />
    </Glyph>
  );
}

/** At the end of a line that is set to one of a few, as iOS marks it. Our own. */
export function ChevronExpandIcon(props: IconBaseProps) {
  return (
    <Glyph
      fill="none"
      stroke="currentColor"
      strokeWidth={24}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M84 100 128 56l44 44M84 156l44 44 44-44" />
    </Glyph>
  );
}

/** Hangs a line on the one over it, as a subcategory on its category. Our own. */
export function BranchIcon(props: IconBaseProps) {
  return (
    <Glyph
      fill="none"
      stroke="currentColor"
      strokeWidth={20}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M40 72v48a32 32 0 0 0 32 32h136M168 112l40 40-40 40" />
    </Glyph>
  );
}

/** Folds and unfolds the sidebar. */
export function SidebarIcon(props: IconBaseProps) {
  return (
    <Glyph {...props}>
      <path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm0,160H88V56H216V200Z" />
    </Glyph>
  );
}

/** Something is under way; the caller spins it. */
export function SpinnerIcon(props: IconBaseProps) {
  return (
    <Glyph {...props}>
      <path d="M128,24a104,104,0,1,0,104,104,14,14,0,0,0-28,0,76,76,0,1,1-76-76,14,14,0,0,0,0-28Z" />
    </Glyph>
  );
}
