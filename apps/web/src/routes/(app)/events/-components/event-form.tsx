import { useForm } from "@tanstack/react-form";
import { DatePicker } from "#/components/date-picker.tsx";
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
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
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
      from: event?.days?.from ?? "",
      to: event?.days?.to ?? "",
      budget: event?.budget ? amountInputText(event.budget.units, getLocale()) : "",
    },
    onSubmit: ({ value }) => {
      const units = evaluateAmount(value.budget);
      // one day alone is a day out, and the two can be picked in either order
      const [from, to] = [value.from || value.to, value.to || value.from].sort();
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
        ...(from && to && { days: { from, to } }),
        ...(event?.excluded && { excluded: event.excluded }),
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
            <div className="flex flex-col gap-2">
              <div className="grid gap-3 sm:grid-cols-2">
                {(["from", "to"] as const).map((name) => (
                  <form.Field key={name} name={name}>
                    {(field) => (
                      <Field>
                        <FieldLabel htmlFor={`event-${name}`}>
                          {name === "from" ? m.event_first_day() : m.event_last_day()}
                        </FieldLabel>
                        <DatePicker
                          id={`event-${name}`}
                          value={field.state.value ? dateOf(field.state.value) : undefined}
                          placeholder={m.event_no_day()}
                          onValueChange={(date) => field.handleChange(isoDate(date))}
                        />
                      </Field>
                    )}
                  </form.Field>
                ))}
              </div>
              <div className="flex min-h-control-sm items-center justify-between gap-3">
                <p className="type-label font-normal text-muted-foreground">
                  {m.event_days_hint()}
                </p>
                <form.Subscribe selector={(state) => state.values.from + state.values.to}>
                  {(days) =>
                    days && (
                      <Button
                        type="button"
                        size="sm"
                        variant="quiet"
                        onClick={() => {
                          form.setFieldValue("from", "");
                          form.setFieldValue("to", "");
                        }}
                      >
                        {m.arrange_reset()}
                      </Button>
                    )
                  }
                </form.Subscribe>
              </div>
            </div>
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
