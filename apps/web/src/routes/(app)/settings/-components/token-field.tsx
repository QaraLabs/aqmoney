import { IoEye, IoEyeOff } from "react-icons/io5";
import { useId, useState } from "react";

import { CopyButton } from "#/components/copy-button.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useOnHidden } from "#/lib/use-on-hidden.ts";
import { useReadToken } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The ZenMoney token this browser keeps (DESIGN.md, Token): what it opens, then the token behind a
// Show button. It lives only in this component's state, read from storage when the reader asks for
// it, never in the URL or history state, and is dropped when they hide it, leave the section, or
// the tab is hidden.
export function TokenField() {
  const titleId = useId();
  const showId = useId();
  const readToken = useReadToken();
  const [token, setToken] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  useOnHidden(() => setToken(null));

  const toggle = () => {
    if (token !== null) {
      setToken(null);
      return;
    }
    setReading(true);
    readToken()
      .then(
        (value) => setToken(value),
        () => toast.add({ title: m.token_read_failed(), type: "error" }),
      )
      .finally(() => setReading(false));
  };

  const shown = token !== null;
  return (
    <FieldGroup className="gap-3">
      <Field orientation="responsive" className="justify-between">
        <FieldContent>
          <FieldTitle id={titleId}>{m.token_title()}</FieldTitle>
          <FieldDescription>{m.token_warning()}</FieldDescription>
        </FieldContent>
        <Button
          variant="secondary"
          id={showId}
          aria-labelledby={`${titleId} ${showId}`}
          aria-expanded={shown}
          aria-controls="token-value"
          disabled={reading}
          onClick={toggle}
        >
          {reading ? (
            <Spinner data-icon="inline-start" />
          ) : shown ? (
            <IoEyeOff data-icon="inline-start" />
          ) : (
            <IoEye data-icon="inline-start" />
          )}
          {shown ? m.token_hide() : m.token_show()}
        </Button>
      </Field>
      <div
        id="token-value"
        hidden={!shown}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        {shown && (
          <>
            <p
              aria-label={m.connect_token_label()}
              className="min-w-0 flex-1 rounded-xl bg-muted px-3 py-2 font-mono text-sm break-all select-all"
            >
              {token}
            </p>
            <CopyButton
              variant="ghost"
              className="max-sm:w-full"
              text={token}
              failed={m.token_copy_failed()}
            />
          </>
        )}
      </div>
    </FieldGroup>
  );
}
