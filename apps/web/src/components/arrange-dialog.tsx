import { IoArrowDown, IoArrowUp } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { moved } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** A list the reader reorders with arrows and, with `onShownChange`, turns items on and off. */
export function ArrangeDialog<T extends string>({
  open,
  onOpenChange,
  title,
  description,
  items,
  onOrderChange,
  onShownChange,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  items: ReadonlyArray<{ id: T; label: string; shown?: boolean }>;
  onOrderChange: (order: Array<T>) => void;
  onShownChange?: (id: T, shown: boolean) => void;
  onReset: () => void;
}) {
  const order = items.map((item) => item.id);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ul className="flex flex-col gap-1">
          {items.map(({ id, label, shown }, index) => (
            <li key={id} className="flex items-center gap-2">
              {onShownChange && shown !== undefined && (
                <Switch
                  aria-label={label}
                  checked={shown}
                  onCheckedChange={(on) => onShownChange(id, on)}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {/* focusable when disabled, so a row moved to an end keeps the keyboard's place */}
              <Button
                variant="quiet"
                size="icon"
                aria-label={m.arrange_up({ name: label })}
                disabled={index === 0}
                focusableWhenDisabled
                onClick={() => onOrderChange(moved(order, id, -1))}
              >
                <IoArrowUp />
              </Button>
              <Button
                variant="quiet"
                size="icon"
                aria-label={m.arrange_down({ name: label })}
                disabled={index === items.length - 1}
                focusableWhenDisabled
                onClick={() => onOrderChange(moved(order, id, 1))}
              >
                <IoArrowDown />
              </Button>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={onReset}>
            {m.arrange_reset()}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{m.arrange_done()}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
