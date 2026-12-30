import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { cn } from "cn";
import { SpinnerIcon } from "#/components/icons.tsx";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <SpinnerIcon
      data-slot="spinner"
      role="status"
      aria-label={m.status_loading()}
      className={cn("size-[18px] animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
