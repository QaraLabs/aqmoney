import { useSelector } from "@tanstack/react-store";
import { IoEllipsisHorizontal } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Whether spending counts credit repayments, one choice for Overview and Breakdown. */
export function RepaymentsMenu({ className }: { className?: string }) {
  const included = useSelector(includeCreditPayments.atom);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="quiet"
            size="icon-sm"
            aria-label={m.overview_spending_options()}
            className={className}
          />
        }
      >
        <IoEllipsisHorizontal className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-max">
        <DropdownMenuCheckboxItem
          variant="box"
          checked={included}
          onCheckedChange={includeCreditPayments.set}
        >
          {m.overview_include_credit_payments()}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
