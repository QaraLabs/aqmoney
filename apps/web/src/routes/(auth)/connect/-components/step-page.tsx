import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** What had the focus went with the step before; the new one is read out from its title. */
const focus = (title: HTMLElement | null) => title?.focus();

/** One step between the sign-in and the app, with the way back to it. */
export function StepPage({
  title,
  description,
  onBack,
  children,
}: {
  title: string;
  description?: string | undefined;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 ref={focus} tabIndex={-1} className="type-headline outline-none">
          {title}
        </h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children}
      <Button variant="quiet" className="self-center" onClick={onBack}>
        {m.back()}
      </Button>
    </>
  );
}
