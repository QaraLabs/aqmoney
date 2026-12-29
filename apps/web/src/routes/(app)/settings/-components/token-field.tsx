import { IoCheckmark, IoCopy, IoEye, IoEyeOff } from "react-icons/io5";
import { useEffect, useId, useRef, useState } from "react";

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
import { useReadToken } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** How long Copy reads "Copied" after a copy. */
const COPIED_MS = 2000;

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
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // a hidden tab hides the token, so it is not on screen when the reader comes back elsewhere
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") {
        setToken(null);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      clearTimeout(copiedTimer.current);
    };
  }, []);

  const toggle = () => {
    if (token !== null) {
      setToken(null);
      setCopied(false);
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

  const copy = (value: string) =>
    void navigator.clipboard.writeText(value).then(
      () => {
        setCopied(true);
        clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => toast.add({ title: m.token_copy_failed(), type: "error" }),
    );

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
            <Button variant="ghost" className="max-sm:w-full" onClick={() => copy(token)}>
              {copied ? (
                <IoCheckmark data-icon="inline-start" />
              ) : (
                <IoCopy data-icon="inline-start" />
              )}
              {copied ? m.token_copied() : m.token_copy()}
            </Button>
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? m.token_copied() : ""}
      </p>
    </FieldGroup>
  );
}
