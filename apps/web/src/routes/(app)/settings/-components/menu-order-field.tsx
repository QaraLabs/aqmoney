import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { useScreens } from "#/hooks/use-screens.ts";
import { screenOrder } from "#/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "#/shared/i18n/messages.js";

// The screens' order: the rail's, the phone bar's and the digit shortcuts'.
export function MenuOrderField() {
  const [open, setOpen] = useOverlay("arrange");
  const screens = useScreens();
  return (
    <Field orientation="horizontal" className="flex-wrap justify-between">
      <FieldTitle>{m.settings_menu()}</FieldTitle>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {m.settings_menu_edit()}
      </Button>
      <ArrangeDialog
        open={open}
        onOpenChange={setOpen}
        title={m.settings_menu()}
        description={m.settings_menu_description()}
        items={screens}
        onOrderChange={screenOrder.set}
        onReset={() => screenOrder.set([])}
      />
    </Field>
  );
}
