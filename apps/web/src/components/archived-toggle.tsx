import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export function ArchivedToggle({
  open,
  onChange,
}: {
  open: boolean;
  onChange: (open: boolean) => void;
}) {
  return (
    <Button variant="quiet" size="sm" aria-expanded={open} onClick={() => onChange(!open)}>
      {open ? m.archived_hide() : m.archived_show()}
    </Button>
  );
}
