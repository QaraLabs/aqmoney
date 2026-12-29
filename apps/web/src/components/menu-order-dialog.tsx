import { ArrangeDialog } from "#/components/arrange-dialog.tsx";
import { useScreens } from "#/hooks/use-screens.ts";
import { screenOrder } from "@aqmoney/core/lib/device-preferences.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * The screens' order: the sidebar's and the digit shortcuts'. The shell mounts it
 * once; the sidebar's menu and Settings open it through the `arrange-menu` overlay.
 */
export function MenuOrderDialog() {
  const [open, setOpen] = useOverlay("arrange-menu");
  return (
    <ArrangeDialog
      open={open}
      onOpenChange={setOpen}
      title={m.settings_menu()}
      description={m.settings_menu_description()}
      items={useScreens()}
      onOrderChange={screenOrder.set}
      onReset={() => screenOrder.set([])}
    />
  );
}
