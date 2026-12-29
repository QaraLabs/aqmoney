import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Field, FieldContent, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** "Also write to ZenMoney", with what it keeps and sends; Settings and the import form both offer it. */
export function MirrorCheckbox({
  id,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{m.mirror_label()}</FieldLabel>
        <FieldDescription>{m.mirror_description()}</FieldDescription>
      </FieldContent>
    </Field>
  );
}
