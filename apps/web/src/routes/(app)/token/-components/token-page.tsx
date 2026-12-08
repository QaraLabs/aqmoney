import { CheckIcon, CopyIcon, EyeIcon, EyeSlashIcon, WarningIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useBackend, useReadToken, useSession } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

/** How long Copy reads "Copied" after a copy. */
const COPIED_MS = 2000;

// The token page (DESIGN.md, Token): a warning first, then the token behind a Show button. The
// token lives only in this component's state, read from storage when the reader asks for it, and
// is dropped when they hide it, leave the page, or the tab is hidden.
export function TokenPage() {
  const demo = useSession() === "demo";
  const aqmoney = useBackend() === "aqmoney";
  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.token_title()}</PageHeaderTitle>
      </PageHeader>
      <Card className="w-full max-w-2xl">
        <CardContent className="flex flex-col gap-5">
          <section aria-labelledby="token-warning" className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <IconChip tone="negative" size="sm">
                <WarningIcon />
              </IconChip>
              <h2 id="token-warning" className="type-title">
                {m.token_warning_title()}
              </h2>
            </div>
            <p className="text-muted-foreground">{m.token_warning()}</p>
          </section>
          {demo ? <p>{m.token_demo()}</p> : aqmoney ? <p>{m.token_aqmoney()}</p> : <TokenReveal />}
        </CardContent>
      </Card>
    </Page>
  );
}

function TokenReveal() {
  const readToken = useReadToken();
  const [token, setToken] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // a hidden tab hides the token, so it is not on screen when the reader comes back elsewhere
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") setToken(null);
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
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        className="self-start max-sm:w-full"
        aria-expanded={shown}
        aria-controls="token-value"
        disabled={reading}
        onClick={toggle}
      >
        {reading ? (
          <Spinner data-icon="inline-start" />
        ) : shown ? (
          <EyeSlashIcon data-icon="inline-start" />
        ) : (
          <EyeIcon data-icon="inline-start" />
        )}
        {shown ? m.token_hide() : m.token_show()}
      </Button>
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
                <CheckIcon data-icon="inline-start" />
              ) : (
                <CopyIcon data-icon="inline-start" />
              )}
              {copied ? m.token_copied() : m.token_copy()}
            </Button>
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? m.token_copied() : ""}
      </p>
    </div>
  );
}
