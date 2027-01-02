import { useEffect, useRef, useState } from "react";
import { IoCheckmark, IoCopy } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** How long it reads "Copied" after a copy. */
const COPIED_MS = 2000;

/** Copies `text`, and says so in its own place. `failed` is the toast for a browser that refuses. */
export function CopyButton({
  text,
  label = m.token_copy(),
  failed,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "onClick"> & {
  text: string;
  label?: string;
  failed: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => toast.add({ title: failed, type: "error" }),
    );

  return (
    <>
      <Button type="button" onClick={copy} {...props}>
        {copied ? <IoCheckmark data-icon="inline-start" /> : <IoCopy data-icon="inline-start" />}
        {copied ? m.token_copied() : label}
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? m.token_copied() : ""}
      </span>
    </>
  );
}
