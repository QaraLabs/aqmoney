import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { isElement } from "#/lib/dom.ts";

// The group is the field: its border, radius, hover wash and focus ring cover the addons too. The
// control inside is bare (no fill, border, radius or hover of its own), and a browser's autofill
// fill is held back, so nothing paints a box inside the rounded border.
// `filled` trades the border for the raised fill (never both, DESIGN.md, Color): a row in a stack
// of fields without labels over them, as in the transaction editor. Focus still draws the border.
const inputGroupVariants = cva(
  "group/input-group relative flex h-control w-full min-w-0 items-center rounded-4xl border transition-colors outline-none in-data-[slot=combobox-content]:focus-within:border-inherit in-data-[slot=combobox-content]:focus-within:ring-0 has-data-[align=block-end]:rounded-2xl has-data-[align=block-start]:rounded-2xl has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-[3px] has-[[data-slot=input-group-control]:focus-visible]:ring-ring/50 has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]]:ring-[3px] has-[[data-slot][aria-invalid=true]]:ring-destructive/20 has-[textarea]:rounded-xl has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5 has-[>[data-align=inline-start]]:[&>textarea]:pl-1.5",
  {
    variants: {
      variant: {
        outline:
          "border-input bg-transparent not-in-data-[slot=combobox-content]:hover:bg-accent glass:border-transparent glass:bg-surface-raised",
        // a search in a screen's header: on glass there, over what scrolls
        header:
          "border-input bg-transparent hover:bg-accent glass:border-transparent glass:material glass:has-[[data-slot=input-group-control]:focus-visible]:border-transparent glass:has-[[data-slot=input-group-control]:focus-visible]:ring-0 max-sm:h-11",
        // a comment row starts one line tall, as tall as the rows beside it, and grows as it is typed
        filled:
          "border-transparent bg-muted hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_5%)] [&>textarea]:min-h-control",
        // a line of a phone's form, as Button's `row`: its name on the left, what is typed on the right, where the
        // caret shows the focus; a comment, which has no name beside it, from the left
        row: "h-11 rounded-none border-0 has-[[data-slot=input-group-control]:focus-visible]:ring-0 has-[textarea]:rounded-none [&_[data-slot=input-group-control]]:type-body [&>[data-align=inline-end]]:mr-0 [&>[data-align=inline-start]]:font-normal [&>[data-align=inline-start]]:text-foreground [&>input]:text-right [&>input]:text-muted-foreground [&>textarea]:min-h-11 [&>textarea]:px-4! [&>textarea]:py-2.75",
      },
    },
    defaultVariants: { variant: "outline" },
  },
);

function InputGroup({
  className,
  variant = "outline",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupVariants>) {
  return (
    <div
      data-slot="input-group"
      data-variant={variant}
      role="group"
      className={cn(inputGroupVariants({ variant }), className)}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-2 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first pl-4 has-[>button]:-ml-1 has-[>kbd]:ml-[-0.15rem]",
        "inline-end": "order-last pr-4 has-[>button]:-mr-1 has-[>kbd]:mr-[-0.15rem]",
        "block-start":
          "order-first w-full justify-start px-3 pt-3 group-has-[>input]/input-group:pt-3 [.border-b]:pb-3",
        "block-end":
          "order-last w-full justify-start px-3 pb-3 group-has-[>input]/input-group:pb-3 [.border-t]:pt-3",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if (isElement(e.target) && e.target.closest("button")) {
          return;
        }
        e.currentTarget.parentElement?.querySelector("input")?.focus();
      }}
      {...props}
    />
  );
}

// The button takes Button's size of the same name, so its height is Button's: given only as a
// class here, a `size-*` lost to the default size's `h-control` and the button stood a field tall
// over the field's border. These are the field's tweaks on top.
const inputGroupButtonVariants = cva("flex items-center gap-2 rounded-4xl text-sm shadow-none", {
  variants: {
    size: {
      xs: "h-6 gap-1 px-1.5 [&>svg:not([class*='size-'])]:size-3.5",
      sm: "",
      // the value a `row` offers at its end, as large as the row's own
      row: "h-row rounded-none px-0 type-title! font-normal hover:bg-transparent",
      "icon-xs": "p-0 has-[>svg]:p-0",
      "icon-sm": "p-0 has-[>svg]:p-0",
      // an action at a `row`'s end: a thumb's width round an icon the size of the row's own
      "icon-lg": "-mr-3 p-0 has-[>svg]:p-0 [&>svg]:size-5!",
    },
  },
  defaultVariants: {
    size: "xs",
  },
});

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> &
  VariantProps<typeof inputGroupButtonVariants> & {
    type?: "button" | "submit" | "reset";
  }) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      size={size}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        "flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 glass:bg-transparent autofill:[transition:background-color_0s_600000s] hover:bg-transparent focus-visible:ring-0 aria-invalid:ring-0",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent py-2 shadow-none ring-0 glass:bg-transparent hover:bg-transparent focus-visible:ring-0 aria-invalid:ring-0",
        className,
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};
