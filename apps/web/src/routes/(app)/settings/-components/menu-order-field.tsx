import { Button } from "#/components/ui/button.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Opens the screens' order (`MenuOrderDialog`, which the shell mounts). */
export function MenuOrderField() {
  const [, setOpen] = useOverlay("arrange-menu");
  return (
    <Field orientation="horizontal" className="flex-wrap justify-between">
      <FieldTitle>{m.settings_menu()}</FieldTitle>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {m.settings_menu_edit()}
      </Button>
    </Field>
  );
}
