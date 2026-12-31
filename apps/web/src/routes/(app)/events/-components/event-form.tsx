import { useForm } from "@tanstack/react-form";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel, FieldError, FieldGroup } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { LifeEvent } from "@aqmoney/core/lib/device-preferences.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

export function EventForm({
  ledger,
  event,
  onSave,
  onClose,
}: {
  ledger: Ledger;
  event: LifeEvent | undefined;
  onSave: (event: LifeEvent) => void;
  onClose: () => void;
}) {
  const instrument = event?.budget?.instrument ?? ledger.currency;
  const form = useForm({
    defaultValues: {
      name: event?.name ?? "",
      participants: event?.participants.join(", ") ?? "",
      budget: event?.budget ? amountInputText(event.budget.units, getLocale()) : "",
    },
    onSubmit: ({ value }) => {
      const units = evaluateAmount(value.budget);
      onSave({
        id: event?.id ?? crypto.randomUUID(),
        name: value.name.trim(),
        participants: [
          ...new Set(
            value.participants
              .split(",")
              .map((n) => n.trim())
              .filter(Boolean),
          ),
        ],
        budget: units === null ? null : { units, instrument },
        transactions: event?.transactions ?? [],
      });
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{event ? m.projection_plan_edit() : m.projection_plan_new()}</DialogTitle>
          <DialogDescription>{m.lab_local()}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
          className="flex flex-col gap-5"
        >
          <FieldGroup>
            <form.Field
              name="name"
              validators={{
                onSubmit: ({ value }) => (value.trim() ? undefined : m.event_required()),
              }}
            >
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>{m.event_name()}</FieldLabel>
                  <Input
                    id={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={!!field.state.meta.errors.length}
                  />
                  <FieldError>{field.state.meta.errors[0]}</FieldError>
                </Field>
              )}
            </form.Field>
            <form.Field name="participants">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>{m.event_participants()}</FieldLabel>
                  <Input
                    id={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
            <form.Field
              name="budget"
              validators={{
                onSubmit: ({ value }) => {
                  if (!value.trim()) {
                    return;
                  }
                  const units = evaluateAmount(value);
                  if (units === null || !Number.isSafeInteger(units)) {
                    return m.editor_problem_amount_invalid();
                  }
                  if (units <= 0) {
                    return m.editor_problem_amount_not_positive();
                  }
                },
              }}
            >
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>
                    {m.nav_budget()} · {ledger.currencyOf(instrument).shortTitle}
                  </FieldLabel>
                  <Input
                    id={field.name}
                    inputMode="decimal"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={!!field.state.meta.errors.length}
                  />
                  <FieldError>{field.state.meta.errors[0]}</FieldError>
                </Field>
              )}
            </form.Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit">{m.editor_save()}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
